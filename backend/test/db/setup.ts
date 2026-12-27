import { prepareTestDatabase } from './database';

export default async function globalSetup() {
  await prepareTestDatabase();
}
