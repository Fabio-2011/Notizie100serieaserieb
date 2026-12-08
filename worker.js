import handler from './api/index.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const query = Object.fromEntries(url.searchParams.entries());

    const req = {
      method: request.method,
      url: request.url,
      headers: Object.fromEntries(request.headers.entries()),
      query: query
    };

    let statusCode = 200;
    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    let responseBody = '';

    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      setHeader(key, value) {
        headers.set(key, value);
        return this;
      },
      json(data) {
        headers.set('Content-Type', 'application/json; charset=utf-8');
        responseBody = JSON.stringify(data);
        return this;
      },
      send(data) {
        responseBody = typeof data === 'object' ? JSON.stringify(data) : String(data);
        return this;
      },
      end(data) {
        if (data) responseBody = String(data);
        return this;
      }
    };

    try {
      await handler(req, res);
      return new Response(responseBody, { status: statusCode, headers });
    } catch (err) {
      return new Response(JSON.stringify({ success: false, error: err.message }), {
        status: 500,
        headers
      });
    }
  }
};
