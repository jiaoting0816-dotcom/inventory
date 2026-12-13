# 库存导航、显示与手续费

以 2.10.3.0 / a8517f5 为基线。用户授权后续同项目将提交号、隔离测试结果与模拟截图自动提交原侧窗口独立验收。仅验收通过才发布，用户体验另记。生产只读核对，禁止试单、自动迁移或回填。

- public/workspace.js 和 workspace.css 管理菜单、七个显示区、指引、批量录入辅助及管理员维护。display.sections 和原 CSV 的财务开关分开。只有保存设置或实际批量入库时保存相应账号选择。旧状态只在读取时提供默认。
- public/finance.js 按已保存的销售行净收入汇总，整单邮费与手续费在展示时按数量分到行，分类赠品按原卡面归属。src/inventory.mjs、summary-sale.mjs、bulk-finance.mjs 保存订单 fee（分）。整单净收入等于实付减邮费减手续费。缺字段视为 0。不从备注推断。批量补销售可逐单录入手续费。
- public/gifts.js 按日期和实际批次扣除选售量，再列赠品。后端继续走原有 FIFO、赠品校验、撤销和重复请求保护。public/detail-operations.js 复用原更正、关联和审计，表格与分组切换不改采购。
- src/standard-roles.mjs 通过既有 settings 的 standard-roles-v1 键单独保存标准名及别名。仅 owner 可保存，需原预览及版本匹配。不重写旧卡池和个人记录。固定编号存在的公共组在读取时投影，私人卡池仅提供录入候选。冲突须人工核对。
- 回归入口为 npm test 与 Wrangler deploy --dry-run。生产回退只切换 Worker 至发布前部署，保留当前数据。不在旧版本下编辑已含平台手续费的订单。
