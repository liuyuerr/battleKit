# 场景与临时美术

[夜间寺院背景](../public/temple.webp) 使用内置 ImageGen 按下方描述生成。原始无损文件保存在制作目录 `artifacts/temple-original.png`，发布物仅带 WebP。转换沿用生成图的构图和画面内容，使用 Sharp 编码为 WebP，`quality=79`、`smartSubsample=true`、`effort=6`。背景是静态场景，角色动作、碰撞和特效可独立替换。

[技能图标](../public/skills) 和 [标志](../public/logo.svg) 为本地 SVG。[角色](../packages/renderer/actors.ts) 采用 Canvas 分部件绘制和程序姿势，[特效](../packages/renderer/fx.ts) 随逻辑时间绘制，[音效](../packages/renderer/audio.ts) 用 Web Audio 合成。场景、角色、图标和音效均随项目提供。

[效果总览](images/gallery.png) 由 `npm run gallery` 逐个运行 19 个技能并抓取其演示帧。首格额外显示命中区域。

[美术交付示例](resources.md) 使用原创的 [青莲序列帧](../examples/art/lotus.png)。图集按 4 列 2 行排列，单格 160 × 160 像素。图片与作者稿或游戏逻辑分离，样例资源只随示例和对应的单技能页面分发。

## 背景生成提示词

Use case: stylized-concept. A professional 2D side-scrolling action RPG battle stage background painting, original East Asian dark fantasy, extra wide landscape aspect 2.2:1. NO people, NO characters, NO monsters or creatures, NO weapons, NO text, no UI, no watermarks. A tranquil, moody night in a ruined mountain temple courtyard. The foreground is a broad flat uninterrupted dark bluish stone fighting platform. Its perfectly horizontal REAR EDGE runs across the full width of image at 60% of image height measured from the top. Bottom 40% is open and clear hand-painted stone pavement with subtle warm reflections, sparse small mossy cracks and a few drifting maple leaves. Empty open space in the center left to right so battles can take place here. Camera low, level, classic side view. Behind the platform at extreme left and right, frame the scene with ornate aged dark wooden pavilion eaves or gnarled pine and deep red maple branches, short stone railings bordering the back and a few glowing golden-orange stone lanterns. In the middle distance, misty silhouettes of ancient East Asian mountain pagodas tucked in layers of blue and turquoise craggy hills, faint warm window lights, atmospheric pale moon partly hidden in clouds at upper right third, deep petrol blue and muted cyan luminous mist against the dark navy foreground, distance recedes in cool haze. Rich, refined Japanese anime action game background art with a painterly graphic brushwork, carefully art directed, sharp elegant shapes, rim-lit stone, saturated but dark, cinematic lighting. Strong sense of distance and parallax layers. No central distracting feature, no dramatic rays, no bright ground, no steps or vertical objects blocking central playing field. Artwork extends to all edges.
