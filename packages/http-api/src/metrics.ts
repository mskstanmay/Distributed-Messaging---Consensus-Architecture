export class MetricsStore {
  private readonly startedAt = new Date();
  private totalRequests = 0;
  private readonly counters = new Map<string, number>();
  private readonly gauges = new Map<string, number>();

  incrementRequests(): void {
    this.totalRequests += 1;
  }

  incrementCounter(name: string, amount = 1): void {
    this.counters.set(name, (this.counters.get(name) ?? 0) + amount);
  }

  setGauge(name: string, value: number): void {
    this.gauges.set(name, value);
  }

  getStartedAt(): string {
    return this.startedAt.toISOString();
  }

  render(serviceName: string, serviceVersion: string): string {
    const lines = [
      "# HELP service_info Static service metadata.",
      "# TYPE service_info gauge",
      `service_info{service="${serviceName}",version="${serviceVersion}"} 1`,
      "# HELP service_uptime_seconds Process uptime in seconds.",
      "# TYPE service_uptime_seconds gauge",
      `service_uptime_seconds{service="${serviceName}"} ${Math.floor((Date.now() - this.startedAt.getTime()) / 1000)}`,
      "# HELP http_requests_total Total HTTP requests handled.",
      "# TYPE http_requests_total counter",
      `http_requests_total{service="${serviceName}"} ${this.totalRequests}`,
    ];

    for (const [name, value] of this.counters.entries()) {
      lines.push(`# TYPE ${name} counter`);
      lines.push(`${name}{service="${serviceName}"} ${value}`);
    }

    for (const [name, value] of this.gauges.entries()) {
      lines.push(`# TYPE ${name} gauge`);
      lines.push(`${name}{service="${serviceName}"} ${value}`);
    }

    return `${lines.join("\n")}\n`;
  }
}
