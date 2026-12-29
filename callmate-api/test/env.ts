// Test environment: separate database, fast mock timing. Loaded before every test file.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://callmate:callmate@localhost:5432/callmate_test';
process.env.JWT_SECRET = 'test-only-user-secret-0123456789';
process.env.ADMIN_JWT_SECRET = 'test-only-admin-secret-0123456789';
process.env.MOCK_SPEED = '0.01';
