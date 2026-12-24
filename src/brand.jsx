/* 脆饭地图品牌视觉：原创吉祥物「脆脆」——奶油色暹罗小猫（深耳 +
   浅褐面罩，呼应小玉）抱着一颗饭团，坐在地图定位针尖上：
   脆（饭团顶的锅巴）+ 饭（饭团海苔）+ 打点（针尖）三合一。
   2026-12-24 按用户贴纸图改版：韩系 3D 黏土贴纸风——圆滚滚
   立体小猫、无描边，靠径向渐变体积光影 + 柔和高光 + 底部环境
   遮蔽塑形，奶油低饱和配色，豆豆眼、ω 嘴、长胡须、粉腮红，
   像软陶手办。构成保留原创，不描摹任何一张贴纸原图。 */
import React, { useId } from "react";
/* 黏土色板：奶油低饱和，光从左上打下来 */
const EYE = "#2e2620";
const WHISKER = "#4a3a2e";
/** 共享的黏土渐变 + 柔焦滤镜，p 为唯一 id 前缀 */
function ClayDefs({ p }) {
    return (<defs>
      {/* 奶油毛：左上受光、边缘收暗，捏出圆滚滚体积 */}
      <radialGradient id={`${p}-fur`} cx="36%" cy="28%" r="82%">
        <stop offset="0%" stopColor="#fdf7e9"/>
        <stop offset="52%" stopColor="#f4e4c4"/>
        <stop offset="84%" stopColor="#e7cfa3"/>
        <stop offset="100%" stopColor="#dbbd8d"/>
      </radialGradient>
      {/* 暹罗面罩：浅褐黏土 */}
      <radialGradient id={`${p}-mask`} cx="40%" cy="30%" r="80%">
        <stop offset="0%" stopColor="#dcbb94"/>
        <stop offset="60%" stopColor="#c6a276"/>
        <stop offset="100%" stopColor="#ab855c"/>
      </radialGradient>
      {/* 深色重点（耳 / 爪 / 脚 / 尾尖） */}
      <radialGradient id={`${p}-dark`} cx="38%" cy="26%" r="82%">
        <stop offset="0%" stopColor="#96755a"/>
        <stop offset="58%" stopColor="#7a5a40"/>
        <stop offset="100%" stopColor="#5f4430"/>
      </radialGradient>
      {/* 口鼻奶油斑 */}
      <radialGradient id={`${p}-muzzle`} cx="42%" cy="30%" r="80%">
        <stop offset="0%" stopColor="#fffaf0"/>
        <stop offset="70%" stopColor="#f7ecd4"/>
        <stop offset="100%" stopColor="#ecd9b4"/>
      </radialGradient>
      {/* 内耳粉 */}
      <radialGradient id={`${p}-inner`} cx="42%" cy="32%" r="80%">
        <stop offset="0%" stopColor="#f6cdbd"/>
        <stop offset="100%" stopColor="#e2a58e"/>
      </radialGradient>
      {/* 腮红：粉色向外晕开 */}
      <radialGradient id={`${p}-blush`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#f0a08c" stopOpacity="0.75"/>
        <stop offset="62%" stopColor="#f0a08c" stopOpacity="0.38"/>
        <stop offset="100%" stopColor="#f0a08c" stopOpacity="0"/>
      </radialGradient>
      {/* 米饭团 */}
      <radialGradient id={`${p}-rice`} cx="36%" cy="24%" r="85%">
        <stop offset="0%" stopColor="#fffdf6"/>
        <stop offset="58%" stopColor="#f8efdb"/>
        <stop offset="100%" stopColor="#e6d5b2"/>
      </radialGradient>
      {/* 海苔 */}
      <linearGradient id={`${p}-nori`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#64755f"/>
        <stop offset="55%" stopColor="#47563f"/>
        <stop offset="100%" stopColor="#35422f"/>
      </linearGradient>
      {/* 锅巴金 */}
      <radialGradient id={`${p}-guoba`} cx="38%" cy="26%" r="82%">
        <stop offset="0%" stopColor="#f2cd85"/>
        <stop offset="60%" stopColor="#e0aa54"/>
        <stop offset="100%" stopColor="#c68c36"/>
      </radialGradient>
      {/* 定位针：柔和珊瑚粉黏土 */}
      <radialGradient id={`${p}-pin`} cx="36%" cy="24%" r="85%">
        <stop offset="0%" stopColor="#f7bcae"/>
        <stop offset="55%" stopColor="#ef9584"/>
        <stop offset="100%" stopColor="#da7261"/>
      </radialGradient>
      {/* 尾巴（描边渐变） */}
      <linearGradient id={`${p}-tail`} x1="0" y1="1" x2="1" y2="0">
        <stop offset="0%" stopColor="#e7cfa3"/>
        <stop offset="100%" stopColor="#f4e4c4"/>
      </linearGradient>
      {/* 高光 / 环境遮蔽的柔焦 */}
      <filter id={`${p}-soft`} x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="1.7"/>
      </filter>
      <filter id={`${p}-softer`} x="-80%" y="-80%" width="260%" height="260%">
        <feGaussianBlur stdDeviation="3.2"/>
      </filter>
      {/* 色块交界微微化开，像黏土颜色揉在一起 */}
      <filter id={`${p}-blend`} x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="0.55"/>
      </filter>
    </defs>);
}
/** 吉祥物全形：猫 + 饭团 + 定位针尖。size 为宽度 px。 */
export function Mascot({ size = 48, className = "" }) {
    const p = useId().replace(/[^a-zA-Z0-9]/g, "");
    return (<svg width={size} height={(size * 112) / 96} viewBox="0 0 96 112" className={className} aria-hidden="true" focusable="false">
      <ClayDefs p={p}/>

      {/* 地面柔影 */}
      <ellipse cx="48" cy="107.5" rx="16" ry="3" fill="#8a6a4a" opacity="0.28" filter={`url(#${p}-softer)`}/>

      {/* 定位针：圆头在猫身后露出两侧，尖朝下 */}
      <path d="M24 71 C24 58.5 34.5 50 48 50 C61.5 50 72 58.5 72 71 C72 85.5 58.5 97.5 48 108.5 C37.5 97.5 24 85.5 24 71 Z" fill={`url(#${p}-pin)`}/>
      <ellipse cx="35" cy="60" rx="6.5" ry="9" fill="#ffffff" opacity="0.4" filter={`url(#${p}-soft)`} transform="rotate(-18 35 60)"/>
      {/* 猫坐在针上的接触影 */}
      <ellipse cx="48" cy="89" rx="17" ry="5" fill="#a04a3a" opacity="0.3" filter={`url(#${p}-soft)`}/>

      {/* 尾巴：右侧弯出，粗圆，深色尾尖 */}
      <path d="M62 83 Q82 82 84.5 63" fill="none" stroke={`url(#${p}-tail)`} strokeWidth="9.5" strokeLinecap="round"/>
      <path d="M84.3 68 Q84.8 63.5 84.5 60.5" fill="none" stroke={`url(#${p}-dark)`} strokeWidth="9" strokeLinecap="round"/>

      {/* 身体：圆滚滚小团子 */}
      <path d="M48 58 C60 58 69.5 66.5 69.5 77.5 C69.5 87.5 60 93.5 48 93.5 C36 93.5 26.5 87.5 26.5 77.5 C26.5 66.5 36 58 48 58 Z" fill={`url(#${p}-fur)`}/>
      {/* 脚掌：深色圆爪子探在针面上 */}
      <ellipse cx="31.5" cy="90.5" rx="8" ry="5" fill={`url(#${p}-dark)`} transform="rotate(-6 31.5 90.5)"/>
      <ellipse cx="64.5" cy="90.5" rx="8" ry="5" fill={`url(#${p}-dark)`} transform="rotate(6 64.5 90.5)"/>
      <ellipse cx="28.5" cy="88.6" rx="3" ry="1.6" fill="#ffffff" opacity="0.35" filter={`url(#${p}-soft)`}/>
      <ellipse cx="61.5" cy="88.6" rx="3" ry="1.6" fill="#ffffff" opacity="0.35" filter={`url(#${p}-soft)`}/>

      {/* 耳朵：圆润三角，深褐 + 粉内耳 */}
      <path d="M29.5 35 Q19.5 12.5 25.5 9.8 Q32.5 7.2 42.5 19.5 Q34.5 24 29.5 35 Z" fill={`url(#${p}-dark)`}/>
      <path d="M66.5 35 Q76.5 12.5 70.5 9.8 Q63.5 7.2 53.5 19.5 Q61.5 24 66.5 35 Z" fill={`url(#${p}-dark)`}/>
      <path d="M30 29.5 Q24.8 16.5 27.6 14.6 Q31.5 13 37 20 Q32.8 23.8 30 29.5 Z" fill={`url(#${p}-inner)`}/>
      <path d="M66 29.5 Q71.2 16.5 68.4 14.6 Q64.5 13 59 20 Q63.2 23.8 66 29.5 Z" fill={`url(#${p}-inner)`}/>

      {/* 头：大圆脸，脸颊鼓鼓 */}
      <path d="M48 15.5 C63 15.5 76.5 26.5 76.5 41.5 C76.5 55.5 64.5 67 48 67 C31.5 67 19.5 55.5 19.5 41.5 C19.5 26.5 33 15.5 48 15.5 Z" fill={`url(#${p}-fur)`}/>
      {/* 暹罗面罩：浅褐色块，边缘揉化 */}
      <path d="M48 32.5 C57.5 32.5 65 39.5 65 48.5 C65 57.5 57.5 64.5 48 64.5 C38.5 64.5 31 57.5 31 48.5 C31 39.5 38.5 32.5 48 32.5 Z" fill={`url(#${p}-mask)`} filter={`url(#${p}-blend)`}/>
      {/* 口鼻奶油斑 */}
      <ellipse cx="48" cy="54.5" rx="9.5" ry="7" fill={`url(#${p}-muzzle)`} filter={`url(#${p}-blend)`}/>
      {/* 头顶柔和高光 */}
      <ellipse cx="35" cy="25" rx="11" ry="5.5" fill="#ffffff" opacity="0.55" filter={`url(#${p}-soft)`} transform="rotate(-18 35 25)"/>
      {/* 下巴落在身体上的影 */}
      <ellipse cx="48" cy="68.5" rx="14" ry="3.6" fill="#b28a62" opacity="0.35" filter={`url(#${p}-soft)`}/>

      {/* 腮红 */}
      <ellipse cx="26.5" cy="52" rx="6.5" ry="4" fill={`url(#${p}-blush)`}/>
      <ellipse cx="69.5" cy="52" rx="6.5" ry="4" fill={`url(#${p}-blush)`}/>

      {/* 豆豆眼 */}
      <circle cx="39.5" cy="45" r="3.1" fill={EYE}/>
      <circle cx="56.5" cy="45" r="3.1" fill={EYE}/>
      {/* ω 嘴 */}
      <path d="M42.3 51.3 Q45.2 55 48 51.8 Q50.8 55 53.7 51.3" fill="none" stroke={EYE} strokeWidth="2" strokeLinecap="round"/>
      {/* 长胡须：每侧三根 */}
      <g stroke={WHISKER} strokeWidth="1.7" strokeLinecap="round">
        <path d="M25 45.5 L13.5 42.5"/>
        <path d="M24.5 50.5 L13 50.8"/>
        <path d="M25.5 55.5 L14.5 58.5"/>
        <path d="M71 45.5 L82.5 42.5"/>
        <path d="M71.5 50.5 L83 50.8"/>
        <path d="M70.5 55.5 L81.5 58.5"/>
      </g>

      {/* 饭团：抱在怀里，顶一片锅巴（脆） */}
      <path d="M48 59.5 C52 59.5 54.5 62.5 57 67 L65.5 84.5 C67.2 88.8 64.5 91.5 60 91.5 L36 91.5 C31.5 91.5 28.8 88.8 30.5 84.5 L39 67 C41.5 62.5 44 59.5 48 59.5 Z" fill={`url(#${p}-rice)`}/>
      {/* 米粒微光点 */}
      <g fill="#e2cfa6" opacity="0.8">
        <circle cx="44" cy="72" r="1"/>
        <circle cx="52.5" cy="74.5" r="0.9"/>
        <circle cx="47.5" cy="69" r="0.8"/>
        <circle cx="55" cy="70.5" r="0.7"/>
      </g>
      <ellipse cx="39.5" cy="74" rx="3.4" ry="6.5" fill="#ffffff" opacity="0.6" filter={`url(#${p}-soft)`} transform="rotate(14 39.5 74)"/>
      {/* 锅巴盖在饭团尖上 */}
      <path d="M40.5 65.5 Q42.2 58.2 48 57.6 Q53.8 58.2 55.5 65.5 L52.4 69 L48.7 65.9 L45 69.3 L42.9 66.3 Z" fill={`url(#${p}-guoba)`}/>
      <ellipse cx="44.8" cy="61.2" rx="3.4" ry="1.7" fill="#ffffff" opacity="0.5" filter={`url(#${p}-soft)`} transform="rotate(-14 44.8 61.2)"/>
      {/* 海苔 */}
      <rect x="42.8" y="79" width="10.4" height="12.5" rx="2.4" fill={`url(#${p}-nori)`}/>
      <rect x="44.4" y="80.5" width="2.4" height="9.5" rx="1.3" fill="#ffffff" opacity="0.28" filter={`url(#${p}-soft)`}/>
      {/* 抱饭团的爪子 */}
      <ellipse cx="31.5" cy="81.5" rx="5" ry="7" fill={`url(#${p}-dark)`} transform="rotate(16 31.5 81.5)"/>
      <ellipse cx="64.5" cy="81.5" rx="5" ry="7" fill={`url(#${p}-dark)`} transform="rotate(-16 64.5 81.5)"/>
      <ellipse cx="29.8" cy="77.5" rx="1.8" ry="2.8" fill="#ffffff" opacity="0.35" filter={`url(#${p}-soft)`} transform="rotate(16 29.8 77.5)"/>
      <ellipse cx="62.8" cy="77.5" rx="1.8" ry="2.8" fill="#ffffff" opacity="0.35" filter={`url(#${p}-soft)`} transform="rotate(-16 62.8 77.5)"/>
    </svg>);
}
/** 简化猫头标记：小尺寸用（无图气泡、品类条、favicon 同源图形）。
    同一套黏土光影，头顶一小片锅巴。 */
export function MascotMark({ size = 24, className = "" }) {
    const p = useId().replace(/[^a-zA-Z0-9]/g, "");
    return (<svg width={size} height={size} viewBox="0 0 96 96" className={className} aria-hidden="true" focusable="false">
      <ClayDefs p={p}/>
      {/* 耳朵 */}
      <path d="M26 40 Q14.5 14 21 10.8 Q29 7.8 41 21.5 Q31.5 26.5 26 40 Z" fill={`url(#${p}-dark)`}/>
      <path d="M70 40 Q81.5 14 75 10.8 Q67 7.8 55 21.5 Q64.5 26.5 70 40 Z" fill={`url(#${p}-dark)`}/>
      <path d="M26.8 33.5 Q20.5 18.5 24 16.3 Q28.5 14.5 35 22.5 Q30 27 26.8 33.5 Z" fill={`url(#${p}-inner)`}/>
      <path d="M69.2 33.5 Q75.5 18.5 72 16.3 Q67.5 14.5 61 22.5 Q66 27 69.2 33.5 Z" fill={`url(#${p}-inner)`}/>
      {/* 头 */}
      <path d="M48 19 C64.5 19 79.5 31 79.5 47.5 C79.5 63 65.5 75.5 48 75.5 C30.5 75.5 16.5 63 16.5 47.5 C16.5 31 31.5 19 48 19 Z" fill={`url(#${p}-fur)`}/>
      {/* 面罩 + 口鼻斑 */}
      <path d="M48 37.5 C58.5 37.5 66.5 45 66.5 54.5 C66.5 64 58.5 71.5 48 71.5 C37.5 71.5 29.5 64 29.5 54.5 C29.5 45 37.5 37.5 48 37.5 Z" fill={`url(#${p}-mask)`} filter={`url(#${p}-blend)`}/>
      <ellipse cx="48" cy="62" rx="10.5" ry="7.6" fill={`url(#${p}-muzzle)`} filter={`url(#${p}-blend)`}/>
      <ellipse cx="33.5" cy="29.5" rx="12" ry="6" fill="#ffffff" opacity="0.55" filter={`url(#${p}-soft)`} transform="rotate(-18 33.5 29.5)"/>
      {/* 腮红 */}
      <ellipse cx="24" cy="58" rx="7" ry="4.4" fill={`url(#${p}-blush)`}/>
      <ellipse cx="72" cy="58" rx="7" ry="4.4" fill={`url(#${p}-blush)`}/>
      {/* 豆豆眼 + ω 嘴 */}
      <circle cx="38.5" cy="51" r="3.4" fill={EYE}/>
      <circle cx="57.5" cy="51" r="3.4" fill={EYE}/>
      <path d="M41.8 58.3 Q44.9 62.3 48 58.8 Q51.1 62.3 54.2 58.3" fill="none" stroke={EYE} strokeWidth="2.2" strokeLinecap="round"/>
      {/* 胡须：小尺寸每侧两根 */}
      <g stroke={WHISKER} strokeWidth="1.9" strokeLinecap="round">
        <path d="M22 51 L10.5 48"/>
        <path d="M22.5 57.5 L11.5 59.5"/>
        <path d="M74 51 L85.5 48"/>
        <path d="M73.5 57.5 L84.5 59.5"/>
      </g>
      {/* 头顶一小片锅巴 */}
      <path d="M39.5 23.5 Q41 16.5 48 16 Q55 16.5 56.5 23.5 L53.4 26.8 L49.9 23.8 L46.3 27.1 L44.2 24.3 Z" fill={`url(#${p}-guoba)`}/>
      <ellipse cx="44.8" cy="19.5" rx="3.2" ry="1.6" fill="#ffffff" opacity="0.5" filter={`url(#${p}-soft)`} transform="rotate(-14 44.8 19.5)"/>
    </svg>);
}
