import { clock } from './clock';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient, Prisma } from '@prisma/client';
@Injectable()
export class Db extends PrismaClient implements OnModuleDestroy {
  async onModuleDestroy() { await this.$disconnect(); }
}
export type Tx = Prisma.TransactionClient;
export const accessible = (userId: string) => ({
  active:true, OR:[{demoExpiresAt:null},{demoExpiresAt:{gt:clock.date()}}],
  memberships:{some:{userId,active:true}}
});

