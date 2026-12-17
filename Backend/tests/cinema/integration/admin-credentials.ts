import assert from 'node:assert/strict';

export function testAdminLogin() {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.CINEMA_TEST_ADMIN_PASSWORD;
    assert(email && password, 'Provide the configured admin login for the isolated test backend.');
    return { email, password, accountType: 'ADMIN' as const };
}
