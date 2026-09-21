// 単体テストはDBに触らないが、モジュールの読み込み時に環境変数が要るので既定値を入れる。
process.env.NODE_ENV ??= 'test';
process.env.DATABASE_URL ??= 'postgres://family:family@localhost:5432/family_tree_test';
process.env.AUTH_SECRET ??= 'test-secret-test-secret-test-secret-123';
process.env.LOG_LEVEL ??= 'fatal';
