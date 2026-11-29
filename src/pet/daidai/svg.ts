// 默认皮肤「呆呆」：原创 Q 版暹罗猫，SVG 部件拆分。
// 坐标系 200×200，所有动画由 daidai.css 驱动（只改 transform / opacity）。

const OUT = '#7A5444'; // 描边：暖棕
const POINT = '#6B4A3A'; // 暹罗重点色：耳朵、爪子、尾巴
const POINT_DARK = '#5A3D30';

const heart = (x: number, y: number, s: number, cls: string) => `
  <g transform="translate(${x} ${y}) scale(${s})"><g class="dd-heart ${cls}">
    <path d="M0 3 C0 -2 -7 -2 -7 3 C-7 7 0 11 0 12.5 C0 11 7 7 7 3 C7 -2 0 -2 0 3Z" fill="#F7899E" stroke="#E0607A" stroke-width="1.2"/>
    <ellipse cx="-3.5" cy="2" rx="1.6" ry="1.1" fill="#FFF" opacity=".8"/>
  </g></g>`;

const sparkle = (x: number, y: number, s: number, cls: string) => `
  <g transform="translate(${x} ${y}) scale(${s})"><g class="dd-sparkle ${cls}">
    <path d="M0 -7 Q1 -1 7 0 Q1 1 0 7 Q-1 1 -7 0 Q-1 -1 0 -7Z" fill="#FFD77A"/>
  </g></g>`;

export const DAIDAI_SVG = `
<svg class="dd" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" aria-label="呆呆">
  <defs>
    <radialGradient id="ddFur" cx="45%" cy="35%" r="75%">
      <stop offset="0" stop-color="#FFF8EE"/>
      <stop offset="1" stop-color="#F3E2CD"/>
    </radialGradient>
    <radialGradient id="ddMask" cx="50%" cy="58%" r="52%">
      <stop offset="0" stop-color="${POINT}" stop-opacity=".95"/>
      <stop offset=".55" stop-color="#7E5A48" stop-opacity=".7"/>
      <stop offset="1" stop-color="#8E6A56" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="ddIris" cx="40%" cy="35%" r="70%">
      <stop offset="0" stop-color="#BFEAFB"/>
      <stop offset="1" stop-color="#6DBDE3"/>
    </radialGradient>
    <linearGradient id="ddTail" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0" stop-color="#8C6753"/>
      <stop offset=".5" stop-color="${POINT}"/>
      <stop offset="1" stop-color="${POINT_DARK}"/>
    </linearGradient>
  </defs>

  <ellipse class="dd-shadow" cx="100" cy="191" rx="54" ry="7"/>

  <g class="dd-all">
    <!-- 尾巴 -->
    <g class="dd-tail">
      <path d="M134 176 C 168 180, 186 156, 174 124" fill="none" stroke="${OUT}" stroke-width="16" stroke-linecap="round"/>
      <path d="M134 176 C 168 180, 186 156, 174 124" fill="none" stroke="url(#ddTail)" stroke-width="11" stroke-linecap="round"/>
    </g>

    <!-- 身体 -->
    <g class="dd-bodyg">
      <ellipse class="dd-body" cx="100" cy="150" rx="52" ry="40" fill="url(#ddFur)" stroke="${OUT}" stroke-width="3"/>
      <ellipse cx="100" cy="160" rx="30" ry="24" fill="#FFFBF5"/>
      <g class="dd-foot dd-foot-l"><ellipse cx="70" cy="186" rx="17" ry="8.5" fill="${POINT}" stroke="${OUT}" stroke-width="2.5"/></g>
      <g class="dd-foot dd-foot-r"><ellipse cx="130" cy="186" rx="17" ry="8.5" fill="${POINT}" stroke="${OUT}" stroke-width="2.5"/></g>
    </g>

    <!-- 头 -->
    <g class="dd-head">
      <g class="dd-ear dd-ear-l">
        <path d="M50 62 C 40 38, 42 16, 55 13 C 66 12, 80 27, 92 40 Z" fill="${POINT}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M56 49 C 51 35, 53 24, 58 22.5 C 64 22, 72 31, 79 38 Z" fill="#E9A1A9" opacity=".85"/>
      </g>
      <g class="dd-ear dd-ear-r">
        <path d="M150 62 C 160 38, 158 16, 145 13 C 134 12, 120 27, 108 40 Z" fill="${POINT}" stroke="${OUT}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M144 49 C 149 35, 147 24, 142 22.5 C 136 22, 128 31, 121 38 Z" fill="#E9A1A9" opacity=".85"/>
      </g>
      <ellipse class="dd-face" cx="100" cy="84" rx="64" ry="52" fill="url(#ddFur)" stroke="${OUT}" stroke-width="3"/>
      <ellipse cx="100" cy="97" rx="42" ry="31" fill="url(#ddMask)"/>

      <!-- 眼睛：睁眼 -->
      <g class="dd-eyes-open">
        <g class="dd-eye">
          <ellipse cx="74" cy="86" rx="11.5" ry="12.5" fill="url(#ddIris)" stroke="#3C5872" stroke-width="2.2"/>
          <g class="dd-pupil">
            <ellipse cx="74" cy="87.5" rx="6.2" ry="7.6" fill="#22304A"/>
            <circle cx="70.5" cy="83" r="3.2" fill="#FFF"/>
            <circle cx="77.5" cy="91.5" r="1.5" fill="#FFF"/>
          </g>
        </g>
        <g class="dd-eye">
          <ellipse cx="126" cy="86" rx="11.5" ry="12.5" fill="url(#ddIris)" stroke="#3C5872" stroke-width="2.2"/>
          <g class="dd-pupil">
            <ellipse cx="126" cy="87.5" rx="6.2" ry="7.6" fill="#22304A"/>
            <circle cx="122.5" cy="83" r="3.2" fill="#FFF"/>
            <circle cx="129.5" cy="91.5" r="1.5" fill="#FFF"/>
          </g>
        </g>
      </g>
      <!-- 眼睛：开心 ^ ^ -->
      <g class="dd-eyes-happy" fill="none" stroke="#3A2A22" stroke-width="4" stroke-linecap="round">
        <path d="M63 90 Q74 76 85 90"/><path d="M115 90 Q126 76 137 90"/>
      </g>
      <!-- 眼睛：闭眼（睡觉） -->
      <g class="dd-eyes-closed" fill="none" stroke="#3A2A22" stroke-width="3.6" stroke-linecap="round">
        <path d="M63 86 Q74 95 85 86"/><path d="M115 86 Q126 95 137 86"/>
      </g>
      <!-- 眼睛：> < -->
      <g class="dd-eyes-squish" fill="none" stroke="#3A2A22" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M65 79 L82 87 L65 95"/><path d="M135 79 L118 87 L135 95"/>
      </g>

      <!-- 腮红 -->
      <g class="dd-blush">
        <ellipse cx="60" cy="104" rx="10" ry="5.5" fill="#F7A3B2" opacity=".6"/>
        <ellipse cx="140" cy="104" rx="10" ry="5.5" fill="#F7A3B2" opacity=".6"/>
      </g>
      <!-- 胡须 -->
      <g stroke="#CDB39C" stroke-width="1.6" stroke-linecap="round" opacity=".9">
        <path d="M44 97 L28 93"/><path d="M44 103 L28 105"/>
        <path d="M156 97 L172 93"/><path d="M156 103 L172 105"/>
      </g>
      <!-- 鼻子和嘴 -->
      <path d="M95 98.5 Q100 95.5 105 98.5 Q102.5 103.5 100 103.5 Q97.5 103.5 95 98.5Z" fill="#3E2820"/>
      <path class="dd-mouth" d="M92 106 Q96 111 100 106 Q104 111 108 106" fill="none" stroke="#2E1E18" stroke-width="2.4" stroke-linecap="round"/>
      <g class="dd-mouth-open">
        <ellipse cx="100" cy="110" rx="6.5" ry="7" fill="#C95A69" stroke="#2E1E18" stroke-width="2"/>
        <ellipse cx="100" cy="113" rx="3.6" ry="2.6" fill="#F59AA7"/>
      </g>

      <!-- 生气符号 -->
      <g class="dd-anger" fill="none" stroke="#E5576A" stroke-width="3" stroke-linecap="round">
        <path d="M146 30 q5 3 1 9"/><path d="M158 30 q-5 3 -1 9"/>
        <path d="M146 47 q5 -3 1 -9"/><path d="M158 47 q-5 -3 -1 -9"/>
      </g>
      <!-- 汗滴 -->
      <path class="dd-sweat" d="M158 56 Q164 66 158 70 Q152 66 158 56Z" fill="#AEE0F5" stroke="#6FB4D6" stroke-width="1.5"/>
    </g>

    <g class="dd-prop dd-sign">
      <rect x="50" y="116" width="100" height="50" rx="12" fill="#FFFDF7" stroke="#C99A7E" stroke-width="3"/>
      <circle cx="62" cy="126" r="2.4" fill="#F2B4BF"/><circle cx="138" cy="126" r="2.4" fill="#F2B4BF"/>
    </g>
    <!-- 前爪 -->
    <g class="dd-paw dd-paw-l"><ellipse cx="80" cy="178" rx="12" ry="9.5" fill="${POINT}" stroke="${OUT}" stroke-width="2.5"/></g>
    <g class="dd-paw dd-paw-r"><ellipse cx="120" cy="178" rx="12" ry="9.5" fill="${POINT}" stroke="${OUT}" stroke-width="2.5"/></g>

    <!-- 道具 -->
    <g class="dd-prop dd-bowl">
      <path d="M58 172 L142 172 Q140 197 100 197 Q60 197 58 172Z" fill="#F8B9C4" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>
      <ellipse cx="100" cy="172" rx="42" ry="6.5" fill="#FDDDE3" stroke="${OUT}" stroke-width="2.5"/>
      <g class="dd-kibble" fill="#B37B53" stroke="#8A5A3B" stroke-width="1">
        <circle cx="84" cy="170" r="4"/><circle cx="95" cy="167.5" r="4"/><circle cx="106" cy="168.5" r="4"/><circle cx="116" cy="170.5" r="4"/><circle cx="100" cy="172" r="3.6"/>
      </g>
      <g fill="#FFF" opacity=".85"><circle cx="100" cy="186" r="3.4"/><circle cx="94.5" cy="181" r="1.6"/><circle cx="100" cy="179.5" r="1.6"/><circle cx="105.5" cy="181" r="1.6"/></g>
    </g>
    <g class="dd-prop dd-waterbowl">
      <path d="M62 174 L138 174 Q136 197 100 197 Q64 197 62 174Z" fill="#B9D7F5" stroke="${OUT}" stroke-width="2.5" stroke-linejoin="round"/>
      <ellipse cx="100" cy="174" rx="38" ry="6" fill="#DFF3FD" stroke="${OUT}" stroke-width="2.5"/>
      <ellipse class="dd-ripple" cx="100" cy="174" rx="14" ry="2.4" fill="none" stroke="#7CC3E6" stroke-width="1.6"/>
    </g>
    <g class="dd-prop dd-fish">
      <path d="M78 122 Q98 108 118 122 Q98 134 78 122Z" fill="#A7CDEB" stroke="${OUT}" stroke-width="2.2"/>
      <path d="M116 122 L128 113 L128 131Z" fill="#A7CDEB" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="87" cy="120" r="1.8" fill="#2E1E18"/>
      <path d="M96 116 Q99 122 96 128" fill="none" stroke="#7FA9CC" stroke-width="1.6"/>
    </g>
    <g class="dd-prop dd-stick">
      <rect x="91" y="106" width="18" height="44" rx="6" fill="#FFE39A" stroke="${OUT}" stroke-width="2.2"/>
      <rect x="91" y="124" width="18" height="12" fill="#F7A3B2"/>
      <path d="M93 106 L107 106" stroke="#FFF7D6" stroke-width="3" stroke-linecap="round"/>
    </g>
    <g class="dd-prop dd-cookie">
      <circle cx="100" cy="124" r="15" fill="#E9B77A" stroke="${OUT}" stroke-width="2.2"/>
      <g fill="#8A5A3B"><circle cx="94" cy="119" r="2.2"/><circle cx="105" cy="122" r="2.2"/><circle cx="98" cy="130" r="2.2"/><circle cx="108" cy="131" r="1.8"/></g>
      <g class="dd-crumbs" fill="#E9B77A"><circle cx="88" cy="146" r="2"/><circle cx="110" cy="150" r="1.6"/><circle cx="100" cy="156" r="1.8"/></g>
    </g>
  </g>

  <!-- 特效 -->
  <g class="dd-fx">
    ${heart(56, 36, 1.1, 'h1')}${heart(146, 26, 0.9, 'h2')}${heart(102, 12, 0.8, 'h3')}
    ${sparkle(40, 70, 1, 's1')}${sparkle(162, 62, 0.8, 's2')}
    <g class="dd-zzz" fill="#9AA6D9" font-family="Arial Rounded MT Bold, Arial, sans-serif" font-weight="700">
      <text class="z1" x="140" y="44" font-size="16">z</text>
      <text class="z2" x="152" y="30" font-size="21">Z</text>
      <text class="z3" x="166" y="14" font-size="14">z</text>
    </g>
  </g>
</svg>`;

/** 只有脸的小头像（用于起名卡片等） */
export const DAIDAI_FACE_SVG = DAIDAI_SVG.replace('class="dd"', 'class="dd dd-face-only" data-a="idle"');
