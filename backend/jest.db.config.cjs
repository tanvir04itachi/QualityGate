// Lane D database suite: runs against a disposable loopback *_test database only (see test/db/database.ts).
module.exports={preset:'ts-jest',testEnvironment:'node',roots:['<rootDir>/test/db'],testMatch:['**/*.db.spec.ts'],globalSetup:'<rootDir>/test/db/setup.ts',globalTeardown:'<rootDir>/test/db/teardown.ts',testTimeout:30000};
