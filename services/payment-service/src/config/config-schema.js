import Joi from 'joi';

export const configSchema = Joi.object({
  // Required Environment Variables
  PORT: Joi.number().port().required().messages({
    'any.required': 'PORT is required',
    'number.port': 'PORT must be a valid port number',
  }),

  MONGODB_URI: Joi.string().uri().required().messages({
    'any.required': 'MONGODB_URI is required',
    'string.uri': 'MONGODB_URI must be a valid URI',
  }),

  // Optional with defaults
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'staging', 'production')
    .default('development'),

  LOG_LEVEL: Joi.string().valid('error', 'warn', 'info', 'debug', 'silent').default('info'),

  REDIS_URL: Joi.string().uri().required().messages({
    'any.required': 'REDIS_URL is required',
    'string.uri': 'REDIS_URL must be a valid URI',
  }),

  RABBITMQ_URL: Joi.string().uri().required().messages({
    'any.required': 'RABBITMQ_URL is required',
    'string.uri': 'RABBITMQ_URL must be a valid URI',
  }),

  // Comma-separated explicit allowlist; unset fails closed in production
  // (see resolveCorsOptions in @ecommerce/common).
  ALLOWED_ORIGINS: Joi.string().optional(),

  // Shared auth: user JWT verification + internal service key.
  // Required in production; test env uses deterministic dummy defaults
  // in @ecommerce/common when unset.
  JWT_SECRET: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.required(),
    otherwise: Joi.optional(),
  }),
  JWT_REFRESH_SECRET: Joi.string().optional(),
  SERVICE_API_KEY: Joi.string().when('NODE_ENV', {
    is: 'production',
    then: Joi.required(),
    otherwise: Joi.optional(),
  }),

  // Explicit opt-in for gateway mock mode; ignored in production.
  PAYMENT_MOCK_MODE: Joi.string().valid('true', 'false').default('false'),

  // Payment Gateway Config
  RAZORPAY_KEY_ID: Joi.string().required().messages({
    'any.required': 'RAZORPAY_KEY_ID is required',
  }),

  RAZORPAY_KEY_SECRET: Joi.string().required().messages({
    'any.required': 'RAZORPAY_KEY_SECRET is required',
  }),

  RAZORPAY_WEBHOOK_SECRET: Joi.string().required().messages({
    'any.required': 'RAZORPAY_WEBHOOK_SECRET is required',
  }),

  // Stripe (Optional). Compose passes empty strings for unset optional
  // values, so empty means disabled rather than a validation error.
  STRIPE_SECRET_KEY: Joi.string().allow('').optional(),

  STRIPE_WEBHOOK_SECRET: Joi.when('STRIPE_SECRET_KEY', {
    is: Joi.string().min(1).required(),
    then: Joi.string().min(1).required().messages({
      'any.required': 'STRIPE_WEBHOOK_SECRET is required when Stripe is enabled',
      'string.empty': 'STRIPE_WEBHOOK_SECRET is required when Stripe is enabled',
    }),
    otherwise: Joi.string().allow('').optional(),
  }),

  STRIPE_PUBLISHABLE_KEY: Joi.when('STRIPE_SECRET_KEY', {
    is: Joi.string().min(1).required(),
    then: Joi.string().min(1).required().messages({
      'any.required': 'STRIPE_PUBLISHABLE_KEY is required when Stripe is enabled',
      'string.empty': 'STRIPE_PUBLISHABLE_KEY is required when Stripe is enabled',
    }),
    otherwise: Joi.string().allow('').optional(),
  }),

  DEFAULT_CURRENCY: Joi.string().default('INR'),

  DEFAULT_PROVIDER: Joi.string().valid('razorpay', 'stripe').default('razorpay'),
}).unknown(true); // unrelated process.env keys are stripped in validateEnv
