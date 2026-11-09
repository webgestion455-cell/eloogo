import React from 'react';
import Svg, { Path } from 'react-native-svg';

export function GoogleMark({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityLabel="Google">
      <Path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.7-.4-4H24v7.6h11a9.4 9.4 0 0 1-4.1 6.2v5h6.7c3.9-3.6 6-8.8 6-14.8Z" />
      <Path fill="#34A853" d="M24 44c5.4 0 10-1.8 13.3-4.8l-6.7-5c-1.8 1.2-4 2-6.6 2-5.1 0-9.4-3.4-11-8H6.1v5.2A20 20 0 0 0 24 44Z" />
      <Path fill="#FBBC05" d="M13 28.2a12 12 0 0 1 0-8.4v-5.2H6.1a20 20 0 0 0 0 18.8L13 28.2Z" />
      <Path fill="#EA4335" d="M24 11.8c2.9 0 5.5 1 7.5 3l5.6-5.6C33.7 5.9 29.4 4 24 4A20 20 0 0 0 6.1 14.6L13 19.8c1.6-4.6 5.9-8 11-8Z" />
    </Svg>
  );
}
