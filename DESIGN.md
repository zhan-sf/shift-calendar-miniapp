# Design System

## Direction

场景是医院走廊或通勤途中单手查看班次：自然绿色页头、温和的灰白背景、清晰但不拥挤的信息密度。

## Color

- Primary: `#177452`
- Primary dark: `#155f45`
- Background: `oklch(1 0 0)` / `#ffffff`
- Surface: `#f2f5f2`
- Ink: `#17231c`
- Muted: `#68736c`
- Success accent: `#2b8b68`
- Warning accent: `#b77b52`

## Typography

使用微信系统字体栈。页面标题 40rpx/600，区块标题 30rpx/600，正文 28rpx/400，辅助文字 24rpx/400。班次文字不小于 22rpx。

## Layout

日历首页使用自定义绿色页头和白色月历卡片。页面水平留白 20–32rpx，卡片圆角 24–28rpx，只使用轻微阴影。月历固定七列，日期格随屏幕宽度均分。

## Components

- Primary button: 深绿色实底、白字、清晰按压态。
- Secondary button: 浅色表面、深色文字。
- Employee chip: 当前人员使用主色实底，其他人员使用浅表面。
- Shift badge: 文字始终显示；颜色由班次文本稳定哈希分配。
- Mapping selector: 原生 picker，显示 Excel 行列编号和预览内容。
- Feedback: 使用微信 toast、modal 和行内提示，不堆叠弹窗。
