# PixelArt 拼豆生成器方案

这是一个零依赖的前端 MVP，目标是先把这条主链路跑通：

1. 用户上传任意图片。
2. 将图片压缩到指定颗粒尺寸，映射到拼豆色盘。
3. 在像素画布上手工改单颗颜色。
4. 输出可打印的拼豆图纸，附带颜色统计、尺寸和板件估算。

直接打开 [index.html](D:\zjlWork\工具类\PixelArt\index.html) 即可运行。

## 已实现

- 图片上传与本地预览
- 透明 PNG 自动按透明通道裁切主体
- 不透明图片自动识别主体并尝试去除背景
- 按指定宽高生成像素图
- 可选抖动量化
- 调色盘选色
- 透明 / 空白笔刷
- 鼠标左键改单颗、右键吸色
- 统计实际豆数、透明格数、已用颜色数、成品尺寸、板件数量
- 生成带坐标和色号编号的图纸
- 导出 PNG
- 浏览器打印或另存 PDF

## 当前数据策略

项目里内置的是 `starter` 级别的演示色盘，不是完整采购级色卡。

- [palettes.js](D:\zjlWork\工具类\PixelArt\palettes.js) 已经把品牌、系列、颗粒尺寸、板件颗数、编码体系、颜色对象结构抽好了。
- 每个颜色对象统一为 `{ id, code, name, hex }`。
- `hex` 仅用于屏幕预览。
- 真正上线时，建议再补一个 `officialCode`、`sku`、`aliases[]`、`lab` 字段。

推荐最终颜色结构：

```js
{
  id: "perler:classic:white",
  code: "P01",
  officialCode: "80-19001",
  name: "White",
  hex: "#F3F3EF",
  aliases: ["white", "01"],
  rgbSource: "official-rgb-chart",
  lab: { l: 95.1, a: 0.2, b: 1.4 }
}
```

## 品牌与类型方案

### 推荐 V1 支持范围

- `Perler Classic 5mm`
- `Hama Midi 5mm`
- `Artkal S-Hard 5mm`

原因：

- 三者都属于主流 5mm 体系，编辑器、板件估算、图纸布局可以共用一套逻辑。
- 这三个品牌已经覆盖了英文世界和欧陆社区里最常见的拼豆需求。
- Artkal 的高色数适合“高还原模式”，Perler/Hama 适合“品牌默认模式”。

### V2 再扩展

- `Perler Mini`
- `Hama Mini`
- `Artkal C / A 2.6mm`
- `Perler Biggie / Hama Maxi / Artkal X 10mm`

原因：

- 迷你系列需要更细的板件颗数规则和更高分辨率导出。
- 10mm 大颗粒更偏儿童和教学场景，图纸布局可以复用，但默认画布参数要分开。

## 色号设计建议

### 1. 系统内部不要直接只存“展示色号”

建议用 `canonicalId` 做主键，避免不同平台同名不同码。

例如：

- `perler:classic:white`
- `hama:midi:01`
- `artkal:s:01`

### 2. Perler 需要“双码制”

Perler 在社区分享里常见 `P01 / P18` 这类短码，但官方零售层又经常以 SKU 或袋装编号出现。

所以 Perler 至少要同时保存：

- 内部主键 `canonicalId`
- 社区短码 `Pxx`
- 官方 SKU

### 3. Hama 适合作为“精确编号导出”的第一品牌

因为 Hama 的数字色号体系更直观，做打印图纸时更容易让用户直接照图找料。

### 4. Artkal 建议走“完整 CSV 导入”

Artkal 色数很大，适合单独维护：

- `S-Hard 5mm`
- `R-Soft 5mm`
- `C-Hard 2.6mm`
- `A-Soft 2.6mm`

建议不要手填，后续直接做一份标准化色卡数据源。

## 推荐产品路线

### 阶段一：可用版

- 上传图片
- 像素化
- 单颗编辑
- 图纸导出
- 支持 3 套 5mm 品牌 starter 色盘

### 阶段二：可卖版

- 裁剪
- 橡皮擦 / 填充 / 吸管
- 撤销重做
- 颜色替换
- 自定义调色盘
- 导出 PDF
- 多板分页

### 阶段三：专业版

- 完整官方色库
- 品牌互转
- 缺货色替代建议
- CIEDE2000 匹配
- 人像专用量化模式
- 成本估算
- 购物清单导出

## 官方资料整理

以下信息用于这个方案的品牌判断和数据建模方向：

- Perler 官方 2025 色卡 PDF：有 `open stock` 活跃颜色说明，并明确颜色会变动  
  [Perler Bead Color Reference 2025](https://perler.com/content/uploaded_images/Perler_Bead-Color-Reference_2025.pdf)
- Perler 官方 5mm 散装页面给出了经典颗粒实物尺寸  
  [6,000 Perler Beads - White](https://perler.com/products/6-000-perler-beads-white)
- Perler 官方 Mini 页面给出了 mini 实物尺寸  
  [2,000 Mini Perler Beads - Black](https://perler.com/products/2000-mini-beads-black)
- Perler 官方 Biggie 页面确认了儿童向大颗粒产品线  
  [Biggie Beads Bucket](https://perler.com/products/biggie-beads/)
- Hama 官方说明了三大尺寸：Mini、Midi、Maxi  
  [Hama Beads Sizes](https://www.hamabeads.com/hama-beads-sizes/)
- Hama 官方说明页提到其主流品牌生态与 50+ 颜色范围  
  [About Hama Beads](https://www.hamabeads.com/about-us/)
- Hama 官方 2023 色卡可见数字色号体系  
  [Colour Chart 2023](https://www.hamabeads.com/wp-content/uploads/2023/05/Colour-Chart-2023.pdf)
- Artkal 官方说明了 A/C/S/R/X 系列、尺寸、软硬和年龄段  
  [How to select Artkal Beads](https://artkalfusebeads.com/blogs/faq/artkal-beads-size)
- Artkal 官方说明了 S 系列 225 色  
  [S-5mm Artkal Color Chart](https://www.artkalfusebeads.com/pages/s-color-chart)
- Artkal 官方说明了软硬 5mm 的差异与兼容性  
  [Hard vs Soft 5mm Artkal Beads](https://www.artkalfusebeads.com/blogs/faq/what-is-different-with-r-5mm-and-s-5mm)

## 下一步我建议

如果你要把这个 MVP 继续做成可上线产品，最值得优先补的三件事是：

1. 做裁剪和缩放区域选择。
2. 把 starter 色盘升级成完整官方色库导入。
3. 把 PNG 图纸导出升级成分页 PDF。
