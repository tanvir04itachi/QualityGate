import 'reflect-metadata';
import { createHash, randomUUID } from 'node:crypto';
import { ArgumentsHost, ExecutionContext, Catch, Controller, ExceptionFilter, Get, HttpException, Module, ServiceUnavailableException, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { json, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { config } from './config/env';
import { command, kinds } from './modules/catalog';
import { Db } from './common/db';
import { unfinishedMigrations } from './common/migrations';
import { SessionGuard } from './common/guard';
import { AuthController } from './modules/auth.controller';
import { PublicController } from './modules/public.controller';
import { AdminController } from './modules/admin.controller';
import { ProjectController } from './modules/project.controller';
import { WorkflowService } from './modules/workflow.service';
import { InsightsController } from './modules/insights.controller';
import { ExportsController } from './modules/exports.controller';
import { RegressionController } from './modules/regression.controller';
import { IntegrationsController } from './modules/integrations.controller';
import { AttachmentsController } from './modules/attachments.controller';
import { PlatformController } from './modules/platform.controller';
import { SecurityController } from './modules/security.controller';
import { ImportsController } from './modules/imports.controller';
import { ExecutionsController } from './modules/executions.controller';
import { clock } from './common/clock';

@Controller('health')
class Health {
  constructor(readonly db: Db) {}
  @Get('live') live() {
    return { status: 'live' };
  }
  @Get('ready') async ready() {
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('Database unavailable.');
    }
    if ((await unfinishedMigrations(this.db)).length) throw new ServiceUnavailableException('Database migrations are incomplete.');
    return { status: 'ready' };
  }
}

/** §8.1: the database cannot be reached, or closed the connection. Commands carry an idempotency key, so a retry is safe. */
const unavailable = (e: unknown) => (e as Error)?.name === 'PrismaClientInitializationError' || ['P1001', 'P1002', 'P1008', 'P1017', 'P2024'].includes((e as { code?: string })?.code ?? '');

@Catch()
class Errors implements ExceptionFilter {
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>(),
      code = (e as { code?: string })?.code;
    // P0001 is raised by the append-only history triggers.
    const status = e instanceof HttpException ? e.getStatus() : code === 'P2002' || code === 'P2025' || code === 'P2034' ? 409 : (e as { type?: string })?.type === 'entity.too.large' ? 413 : unavailable(e) ? 503 : 500;
    const message =
      e instanceof HttpException
        ? e.message
        : status === 409
          ? 'Record changed or already exists. Refresh and try again.'
          : status === 413
            ? 'Request exceeds the size limit.'
            : status === 503
              ? 'The service is temporarily unavailable. Please try again.'
              : 'The operation could not be completed.';
    // §8.1: field errors on validation, current revision on a stale write.
    const body = e instanceof HttpException ? e.getResponse() : null;
    const { fieldErrors, currentRevision } = (body && typeof body === 'object' ? body : {}) as { fieldErrors?: unknown; currentRevision?: number };
    const requestId = res.getHeader('x-request-id');
    if (status === 500 || unavailable(e)) console.error(JSON.stringify({ level: 'error', event: 'unhandled', requestId, error: (e as Error)?.name, code }));
    res.status(status).json({ code: 'QG_' + status, message, ...(fieldErrors ? { fieldErrors } : {}), ...(currentRevision ? { currentRevision } : {}), requestId });
  }
}

const cfg = config();

/**
 * NFR-04: requests are counted per signed-in session, so people sharing an address do not exhaust each
 * other's allowance. Only a validly signed cookie counts as a session; everything else is counted by address.
 */
const jwt = new JwtService({ secret: cfg.JWT_SECRET });
function client(req: Record<string, any>): string {
  try {
    return 's:' + jwt.verify(req.cookies?.qg_access, { algorithms: ['HS256'] }).sid;
  } catch {
    return 'ip:' + req.ip;
  }
}
const pathOf = (ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Request>().path;

@Module({
  imports: [
    JwtModule.register({ secret: cfg.JWT_SECRET }),
    ThrottlerModule.forRoot([
      // Per-route limits (sign-in, integrations) override this one with @Throttle.
      { name: 'default', ttl: 60000, limit: cfg.API_RATE_LIMIT_PER_MINUTE, getTracker: client },
      // All routes together.
      { name: 'general', ttl: 60000, limit: cfg.API_RATE_LIMIT_PER_MINUTE, getTracker: client, generateKey: (_ctx, tracker) => 'general:' + tracker },
      {
        name: 'account',
        ttl: 900000,
        limit: cfg.LOGIN_ACCOUNT_LIMIT,
        skipIf: ctx => pathOf(ctx) !== '/api/v1/auth/login',
        getTracker: req => createHash('sha256').update(req.ip + '|' + String(req.body?.email ?? '').trim().toLowerCase()).digest('hex'),
      },
    ]),
  ],
  controllers: [
    Health,
    AuthController,
    SecurityController,
    AdminController,
    PlatformController,
    ProjectController,
    InsightsController,
    ExportsController,
    ImportsController,
    ExecutionsController,
    RegressionController,
    IntegrationsController,
    AttachmentsController,
    PublicController,
  ],
  providers: [Db, SessionGuard, WorkflowService, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
class App {}

/** Integration routes authenticate with a scoped bearer token instead of a browser session. */
const integrationPrefix = '/api/v1/integrations/';
const sessionEntry = ['/api/v1/auth/login', '/api/v1/auth/bootstrap', '/api/v1/demo/sessions', '/api/v1/auth/mfa', '/api/v1/auth/refresh'];
// auth/refresh checks the CSRF token itself; it must see a replayed credential to detect reuse (NFR-03).

export async function build() {
  const origin = cfg.APP_ORIGIN;
  const app = await NestFactory.create<NestExpressApplication>(App, { logger: ['error', 'warn'], bodyParser: false });
  if (cfg.TRUST_PROXY) app.set('trust proxy', 1);
  const limit = Math.ceil(Math.max(cfg.REPORT_MAX_BYTES, cfg.ATTACHMENT_MAX_BYTES) * 1.4) + 65536;
  app.use(helmet(), cookieParser(), json({ limit }));
  const db = app.get(Db);
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    const requestId = randomUUID();
    res.setHeader('x-request-id', requestId);
    if (cfg.LOG_REQUESTS) {
      const started = process.hrtime.bigint();
      // NFR-14 / FR-18-05: no query strings, bodies, cookies or public keys.
      const path = req.path.replace(/[0-9a-f]{40,}/gi, '[key]');
      res.on('finish', () => {
        const durationMs = Math.round(Number(process.hrtime.bigint() - started) / 1e5) / 10;
        console.log(JSON.stringify({ level: 'info', event: 'request', time: clock.date().toISOString(), requestId, method: req.method, path, status: res.statusCode, durationMs }));
      });
    }
    if (!req.path.startsWith('/api/v1/public/')) res.setHeader('cache-control', 'no-store');
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const deny = () => res.status(403).json({ code: 'QG_403', message: 'Request origin or session check failed.', requestId: res.getHeader('x-request-id') });
    if (req.path.startsWith(integrationPrefix)) {
      // Machine callers never send cookies; a browser that does is refused.
      if (req.cookies.qg_access || req.cookies.qg_refresh || req.get('origin')) return deny();
      return next();
    }
    if (req.get('origin') !== origin) return deny();
    if (req.cookies.qg_refresh && !sessionEntry.includes(req.path)) {
      try {
        const { digest } = await import('./modules/auth.controller');
        const session = await db.session.findUnique({ where: { refreshHash: digest(req.cookies.qg_refresh) } });
        if (!session || session.csrf !== req.get('x-csrf-token') || session.csrf !== req.cookies.qg_csrf) return deny();
      } catch {
        return res.status(503).json({ message: 'Database temporarily unavailable.' });
      }
    } else if (req.cookies.qg_access && !req.cookies.qg_refresh) return deny();
    next();
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalFilters(new Errors());
  if (cfg.NODE_ENV !== 'production') SwaggerModule.setup('api/docs', app, openapi(app));
  return app;
}

/** The generated contract, with the validated body of every record kind and command as named schemas. */
export function openapi(app: NestExpressApplication) {
  const spec = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('QualityGate API').setVersion('0.2').addCookieAuth('qg_access').addBearerAuth().build());
  const schema = (s: z.ZodType) => {
    const { $schema: _, ...rest } = z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown>;
    return rest;
  };
  spec.components = { ...spec.components, schemas: { ...spec.components?.schemas, RecordCommand: schema(command), ...Object.fromEntries(Object.entries(kinds).map(([k, v]) => ['Data_' + k, schema(v.form)])) } as never };
  return spec;
}

export async function start() {
  const app = await build();
  const server = await app.listen(cfg.PORT, cfg.HOST);
  // The web server reuses idle connections. Closing them first (Node's default is 5 seconds) would fail a request already on its way.
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  return app;
}
if (require.main === module)
  start().catch(e => {
    console.error(e.message);
    process.exitCode = 1;
  });
