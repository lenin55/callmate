import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { session } from '../lib/session';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  session.reload();
});
