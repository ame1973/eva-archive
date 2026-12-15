'use client';

/** Unknown locale-prefixed routes redirect home, like the English
 *  not-found route (the preferences-init script then lands the
 *  reader in their saved language). */
import { useEffect } from 'react';

export default function LocaleNotFound() {
  useEffect(() => {
    location.replace('/' + location.hash);
  }, []);
  return null;
}
