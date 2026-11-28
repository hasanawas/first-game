import { describe, it, expect } from 'vitest';
import { cleanUrl } from '../src/net/api';

describe('Supabase URL clean-up', () => {
  it('keeps only the project address', () => {
    expect(cleanUrl('https://abc.supabase.co/rest/v1/')).toBe('https://abc.supabase.co');
    expect(cleanUrl(' "https://abc.supabase.co/" ')).toBe('https://abc.supabase.co');
    expect(cleanUrl('abc.supabase.co')).toBe('https://abc.supabase.co');
    expect(cleanUrl('')).toBeUndefined();
  });
});
