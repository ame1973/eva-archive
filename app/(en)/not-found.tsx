'use client';

/**
 * Unknown routes: the original single-page site fell back to the home
 * view for any unrecognised hash, so unknown paths redirect home
 * (preserving a legacy #view/sub hash for the shell to honour)
 * instead of showing a framework 404 page.
 */
import { useEffect } from 'react';

export default function NotFound() {
  useEffect(() => {
    location.replace('/' + location.hash);
  }, []);
  return null;
}
