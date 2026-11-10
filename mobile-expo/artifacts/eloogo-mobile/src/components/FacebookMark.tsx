import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export function FacebookMark({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Facebook">
      <Circle cx="12" cy="12" r="12" fill="#1877F2" />
      <Path
        fill="#FFFFFF"
        d="M13.5 20v-7h2.35l.35-2.73H13.5V8.53c0-.79.22-1.33 1.35-1.33h1.44V4.76c-.25-.03-1.1-.11-2.1-.11-2.08 0-3.5 1.27-3.5 3.6v2.02H8.34V13h2.35v7h2.81Z"
      />
    </Svg>
  );
}
