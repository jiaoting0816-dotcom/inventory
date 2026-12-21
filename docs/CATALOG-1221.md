# 12 月 21 日目录、选卡和提示

基线 76eaa25，2.11.3.0。P0 目录和筛选独立复验通过后做 P1 共用选卡、快速名称和文字清单。P1 通过后做 P2 帮助和全流程检查。三期全部通过才统一发布一次。各阶段不更新产品版本，不连接生产数据库，也不定时同步。

## P0 复现

在项目仓库使用 Node 22 和 Python 3。核验原交接包后执行以下命令。输出目录须在 Git 外。

```sh
python3 -B ../outputs/catalog-handoff-1221/verify.py
node scripts/rehearse-catalog.mjs ../outputs/catalog-handoff-1221 ../outputs/shiishopping-audit-1218/catalog.json ../outputs/catalog-replay
cmp src/catalog-reference.json ../outputs/catalog-replay/reference.json
node --test tests/*.test.mjs
```

- scripts/frozen-scope.py 校验三表固定摘要，scripts/catalog-plan.mjs 只接受公共目录，使用来源池和原卡 ID 定位。冻结系列号用于固定分组种子，禁止按新排序重新编号。来源变更、编号冲突和缺旧引用阻断整批。新增分组独立插入，原组合有明确匹配时沿用其 pool_id、cp_id。成员和图片槽位不作原地更新。
- src/catalog-reference.json 只含公开来源、卡号和旧版本的只读查找索引，来自上述三表。历史对照不写回旧目录。17 款疑点不绑定，保留原图。复查新增 88 款不在冻结输入内。旧扭蛋系列继续单独显示。
- src/catalog-directory.mjs 为公共选卡和旧链接提供来源信息。原池类型仅用于溯源，筛选按收藏分类。S005 为套卡，S006 为随机卡。手动检查链接差异只读，受管理员权限约束。图片按需读取白名单地址，浏览器解码失败提供重试。53 款保号、3 条改址留待核对。不将图片存在视为库存。
- 模拟器仅在内存校验回退，先比业务表指纹，再逐条核对本轮新增内容。任何后续引用或差异都停止回退。实际发布前要重新取得私有可恢复备份，在副本按当时目录重算。旧版本代码回滚与目录撤回分开，不能用旧快照覆盖并发操作。
