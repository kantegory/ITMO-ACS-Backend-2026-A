export class ServiceClient {
    constructor(
        private readonly baseUrl: string,
        private readonly serviceKey: string,
    ) {}

    async request<T>(
        method: string,
        path: string,
        body?: unknown,
        headers: Record<string, string> = {},
    ): Promise<T> {
        const url = `${this.baseUrl.replace(/\/$/, '')}${path}`;
        const res = await fetch(url, {
            method,
            headers: {
                'Content-Type': 'application/json',
                'X-Service-Key': this.serviceKey,
                ...headers,
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });

        if (!res.ok) {
            let message = `Service request failed: ${method} ${path} -> ${res.status}`;
            try {
                const data = (await res.json()) as { message?: string };
                if (data.message) message = data.message;
            } catch {
                /* ignore */
            }
            const err: any = new Error(message);
            err.httpCode = res.status;
            throw err;
        }

        if (res.status === 204) return undefined as T;
        return (await res.json()) as T;
    }

    get<T>(path: string, headers?: Record<string, string>) {
        return this.request<T>('GET', path, undefined, headers);
    }

    post<T>(path: string, body?: unknown, headers?: Record<string, string>) {
        return this.request<T>('POST', path, body, headers);
    }

    delete<T>(path: string, headers?: Record<string, string>) {
        return this.request<T>('DELETE', path, undefined, headers);
    }
}
