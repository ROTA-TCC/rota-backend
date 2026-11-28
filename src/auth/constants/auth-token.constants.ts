/** Token type claims used to prevent a 2FA token from being used as an access token. */
export const ACCESS_TOKEN_TYPE = 'access';
export const TWO_FACTOR_TOKEN_TYPE = 'two-factor';

/** Audiences bound to each token type. */
export const ACCESS_TOKEN_AUDIENCE = 'rota-api';
export const TWO_FACTOR_TOKEN_AUDIENCE = 'rota-two-factor';

/** Lifetimes accepted by JwtService's `expiresIn` option. */
export const ACCESS_TOKEN_EXPIRES_IN = '15m';
export const TWO_FACTOR_TOKEN_EXPIRES_IN = '10m';
