import { describe, it, expect } from 'vitest';
import { isPrivateIpv4, isPrivateIpv6, SafeUrlError } from '@/lib/ssrf';

describe('SSRF-защита: приватные IPv4 (ТЗ §10, §17)', () => {
  it('localhost-сети запрещены', () => {
    expect(isPrivateIpv4('127.0.0.1')).toBe(true);
    expect(isPrivateIpv4('10.0.0.1')).toBe(true);
    expect(isPrivateIpv4('172.16.0.1')).toBe(true);
    expect(isPrivateIpv4('192.168.1.1')).toBe(true);
    expect(isPrivateIpv4('169.254.169.254')).toBe(true); // metadata endpoint
    expect(isPrivateIpv4('0.0.0.0')).toBe(true);
    expect(isPrivateIpv4('100.64.0.1')).toBe(true); // CGNAT
    expect(isPrivateIpv4('224.0.0.1')).toBe(true); // multicast
  });

  it('публичные адреса разрешены', () => {
    expect(isPrivateIpv4('8.8.8.8')).toBe(false);
    expect(isPrivateIpv4('93.184.216.34')).toBe(false);
    expect(isPrivateIpv4('172.15.0.1')).toBe(false); // 172.15 — публичный
    expect(isPrivateIpv4('172.32.0.1')).toBe(false); // 172.32 — публичный
  });

  it('IPv6-локальные запрещены', () => {
    expect(isPrivateIpv6('::1')).toBe(true);
    expect(isPrivateIpv6('::')).toBe(true);
    expect(isPrivateIpv6('fe80::1')).toBe(true);
    expect(isPrivateIpv6('fc00::1')).toBe(true);
    expect(isPrivateIpv6('fd12::1')).toBe(true);
    expect(isPrivateIpv6('::ffff:127.0.0.1')).toBe(true); // IPv4-mapped
    expect(isPrivateIpv6('2606:4700::1111')).toBe(false);
  });
});

describe('SafeUrlError коды', () => {
  it('несёт код ошибки для API-ответа', () => {
    const e = new SafeUrlError('private_ip', 'Приватные адреса запрещены');
    expect(e.code).toBe('private_ip');
    expect(e.message).toContain('Приватные');
  });
});
