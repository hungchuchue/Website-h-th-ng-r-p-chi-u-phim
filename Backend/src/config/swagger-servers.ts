import defaults from './server-defaults.json';

export function swaggerServers(environment = process.env.NODE_ENV || 'development') {
    const relative = { url: '/api/v1', description: 'Same origin' };
    const local = ['development', 'test'].includes(environment);
    const servers = local
        ? [{ url: `http://localhost:${process.env.PORT || defaults.port}/api/v1`, description: 'HTTP' }]
        : [relative];
    const configured = process.env.SWAGGER_HTTPS_ORIGIN;
    if (configured) {
        const url = new URL(configured);
        if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
            throw new Error('SWAGGER_HTTPS_ORIGIN must be an HTTPS origin.');
        servers.push({ url: url.origin + '/api/v1', description: 'HTTPS' });
    }
    if (local) servers.push(relative);
    return servers;
}

// swagger-ui-express serializes this interceptor into the browser initializer.
export const swaggerUiOptions = {
    persistAuthorization: false,
    validatorUrl: null,
    requestInterceptor: (request: { url: string; headers: Record<string, string> }) => {
        const target = new URL(request.url, location.href);
        if (target.protocol === 'https:' && target.hostname.endsWith('.ngrok-free.dev'))
            request.headers['ngrok-skip-browser-warning'] = '1';
        return request;
    },
};
