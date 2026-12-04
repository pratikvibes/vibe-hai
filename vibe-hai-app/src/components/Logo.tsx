import React from 'react';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  LinearGradient as SvgGrad,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

const GROOVES = Array.from({ length: 20 }, (_, i) => 104 + i * 4.2);

export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Defs>
        <SvgGrad id="lm-g" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FF5A45" />
          <Stop offset="0.5" stopColor="#E8456B" />
          <Stop offset="1" stopColor="#2FC2A8" />
        </SvgGrad>
        <RadialGradient id="lm-bg" cx="0.5" cy="0.5" r="0.75">
          <Stop offset="0" stopColor="#18181F" />
          <Stop offset="1" stopColor="#0E0E12" />
        </RadialGradient>
        <RadialGradient id="lm-vinyl" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#15151B" />
          <Stop offset="0.65" stopColor="#0D0D11" />
          <Stop offset="1" stopColor="#09090C" />
        </RadialGradient>
        <SvgGrad id="lm-metal" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#CFCCC2" />
          <Stop offset="0.4" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#B9B6AB" />
        </SvgGrad>
        <ClipPath id="lm-disc">
          <Circle cx="256" cy="256" r="192" />
        </ClipPath>
      </Defs>

      <Rect width="512" height="512" rx="104" fill="url(#lm-bg)" />
      <Rect x="2" y="2" width="508" height="508" rx="102" fill="none" stroke="#6A6A7E" strokeWidth="5" />
      <Circle cx="256" cy="256" r="197" fill="#101015" stroke="#1D1D25" strokeWidth="2" />
      <Circle cx="256" cy="256" r="192" fill="url(#lm-vinyl)" />
      <G clipPath="url(#lm-disc)">
        {GROOVES.map((r, i) => (
          <Circle
            key={r}
            cx="256"
            cy="256"
            r={r}
            fill="none"
            stroke={i % 2 ? '#1C1C24' : '#2A2A34'}
            strokeWidth={i % 2 ? 0.8 : 1.2}
          />
        ))}
      </G>
      <Circle cx="256" cy="256" r="80" fill="#0A0A0D" />
      <Circle cx="256" cy="256" r="76" fill="url(#lm-g)" />
      <Circle cx="256" cy="256" r="61" fill="none" stroke="#FFFFFF" strokeOpacity={0.32} strokeWidth="1.5" />
      <Circle cx="256" cy="256" r="13" fill="#0E0E12" stroke="#F4F3EE" strokeOpacity={0.8} strokeWidth="2" />

      <Circle cx="432" cy="86" r="32" fill="#15151B" stroke="#2A2A34" strokeWidth="3" />
      <Path
        d="M432 86L418 262L342 350"
        fill="none"
        stroke="url(#lm-metal)"
        strokeWidth="14"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="432" cy="86" r="20" fill="#E4E1D6" stroke="#8A877C" strokeWidth="1.5" />
      <Circle cx="418" cy="262" r="9" fill="#E4E1D6" stroke="#8A877C" strokeWidth="1.2" />
      <G transform="translate(327.6 366.7) rotate(130.8)">
        <Rect x="-28" y="-13" width="56" height="26" rx="9" fill="#FFFFFF" stroke="#9B988D" strokeWidth="2" />
        <Rect x="-6" y="-8" width="24" height="16" rx="4" fill="#15151B" />
        <Rect x="-4" y="-6" width="20" height="3" rx="1.5" fill="url(#lm-g)" />
      </G>
    </Svg>
  );
}

export function LogoWordmark({ height = 32 }: { height?: number }) {
  const width = Math.round((177.3 / 44) * height);
  return (
    <Svg width={width} height={height} viewBox="0 0 177.3 44">
      <Defs>
        <SvgGrad id="lw-g" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FF5A45" />
          <Stop offset="0.5" stopColor="#E8456B" />
          <Stop offset="1" stopColor="#2FC2A8" />
        </SvgGrad>
      </Defs>
      <G transform="scale(0.0859)">
        <Rect width="512" height="512" rx="104" fill="#15151B" />
        <Rect x="2" y="2" width="508" height="508" rx="102" fill="none" stroke="#6A6A7E" strokeWidth="5" />
        <Circle cx="256" cy="256" r="192" fill="#0D0D11" stroke="#2A2A34" strokeWidth="3" />
        <Circle cx="256" cy="256" r="76" fill="url(#lw-g)" />
        <Circle cx="256" cy="256" r="14" fill="#0E0E12" stroke="#F4F3EE" strokeWidth="3" />
        <Path d="M432 86L418 262L342 350" fill="none" stroke="#E9E6DC" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
      </G>
      <Path
        d="M63.188 31.2H70.103L77.397 9.374H71.655L68.74 18.91C68.008 21.4 67.349 24.052 66.675 26.967C65.972 24.066 65.283 21.386 64.536 18.91L61.504 9.374H55.688Z M79.171 31.2H84.283V14.823H79.171Z M81.719 12.904C83.184 12.904 84.371 11.805 84.371 10.443C84.371 9.081 83.184 7.982 81.719 7.982C80.269 7.982 79.083 9.081 79.083 10.443C79.083 11.805 80.269 12.904 81.719 12.904Z M96.896 31.434C100.529 31.434 103.458 28.578 103.458 23.026C103.458 17.284 100.367 14.618 96.925 14.618C94.318 14.618 92.911 16.156 92.296 17.636H92.179V9.374H87.067V31.2H92.12V28.549H92.296C92.941 30.028 94.391 31.434 96.896 31.434Z M95.153 27.45C93.204 27.45 92.062 25.707 92.062 23.026C92.062 20.316 93.204 18.617 95.153 18.617C97.13 18.617 98.199 20.36 98.199 23.026C98.199 25.692 97.115 27.45 95.153 27.45Z M113.229 31.508C117.199 31.508 119.88 29.706 120.7 26.864L116.144 26.117C115.734 27.216 114.694 27.802 113.317 27.802C111.384 27.802 110.08 26.63 109.992 24.257H120.934V22.968C120.934 17.562 117.638 14.618 113.039 14.618C108.117 14.618 104.968 18.016 104.968 23.07C104.968 28.314 108.088 31.508 113.229 31.508Z M110.021 21.283C110.212 19.481 111.281 18.324 113.083 18.324C114.87 18.324 115.881 19.423 116.086 21.283Z"
        fill="#F4F3EE"
      />
      <Path
        d="M129.592 31.2H134.763V22.162H143.479V31.2H148.635V9.374H143.479V17.943H134.763V9.374H129.592Z M156.019 31.493C158.289 31.493 159.871 30.585 160.765 28.9H160.896V31.2H165.701V20.082C165.701 16.566 162.493 14.618 158.421 14.618C154.319 14.618 151.741 16.537 151.097 19.335L155.726 19.935C156.004 18.91 156.956 18.251 158.377 18.251C159.769 18.251 160.604 18.895 160.604 20.023V20.082C160.604 21.093 159.49 21.298 156.722 21.532C153.411 21.81 150.628 23.026 150.628 26.659C150.628 29.896 152.869 31.493 156.019 31.493Z M157.571 28.109C156.341 28.109 155.462 27.523 155.462 26.425C155.462 25.341 156.312 24.696 157.82 24.476C158.772 24.33 160.062 24.11 160.647 23.803V25.37C160.647 26.981 159.285 28.109 157.571 28.109Z M168.485 31.2H173.597V14.823H168.485Z M171.034 12.904C172.499 12.904 173.685 11.805 173.685 10.443C173.685 9.081 172.499 7.982 171.034 7.982C169.584 7.982 168.397 9.081 168.397 10.443C168.397 11.805 169.584 12.904 171.034 12.904Z"
        fill="url(#lw-g)"
      />
    </Svg>
  );
}
