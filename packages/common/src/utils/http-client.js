import axios from 'axios';
import { serviceAuthHeaders } from '../middlewares/auth.js';

/**
 * HTTP client for internal service-to-service calls.
 *
 * Every request carries the shared service key (X-Service-Api-Key from
 * SERVICE_API_KEY) so downstream services can distinguish internal calls
 * from public traffic. Callers may still pass per-request headers such as
 * the end user's Authorization token.
 */
export class HTTPClient {
  constructor(baseURL, timeout = 30000) {
    this.client = axios.create({
      baseURL,
      timeout,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    this.client.interceptors.request.use(
      (config) => {
        config.headers = serviceAuthHeaders(config.headers || {});
        return config;
      },
      (error) => Promise.reject(error),
    );

    // Response Interceptor (Unifies error format)
    this.client.interceptors.response.use(
      (response) => response.data,
      (error) => {
        const message =
          error.response?.data?.error?.message || error.message || 'Internal Service Call Failed';
        const wrapped = new Error(message);
        wrapped.status = error.response?.status;
        wrapped.code = error.response?.data?.error?.code;
        return Promise.reject(wrapped);
      },
    );
  }

  // Accept either a plain header map or an axios-style { headers: {...} }
  // object (existing callers use both shapes).
  normalizeHeaders(headers = {}) {
    if (
      headers &&
      typeof headers === 'object' &&
      headers.headers &&
      typeof headers.headers === 'object'
    ) {
      return headers.headers;
    }
    return headers || {};
  }

  async get(path, headers = {}) {
    return this.client.get(path, { headers: this.normalizeHeaders(headers) });
  }

  async post(path, data, headers = {}) {
    return this.client.post(path, data, {
      headers: this.normalizeHeaders(headers),
    });
  }

  async put(path, data, headers = {}) {
    return this.client.put(path, data, {
      headers: this.normalizeHeaders(headers),
    });
  }

  async delete(path, headers = {}) {
    return this.client.delete(path, {
      headers: this.normalizeHeaders(headers),
    });
  }
}
