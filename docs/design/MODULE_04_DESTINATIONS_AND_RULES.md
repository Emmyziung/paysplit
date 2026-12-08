# Module 4 design references

## 1. Wallets

The official Figma MCP returned the Starter plan quota error on December 8, 2026. The Wallet reference images below were rendered locally from the owner’s saved `PaySplit.fig`. The local renderer uses fallback fonts for text it cannot render with its bundled fonts.

- Wallet list at 1440 px and 390 px. [Desktop frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6049-28190), [mobile frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6330-11220), [local desktop render](.references/module-04-wallet-list-desktop.png), [local mobile render](.references/module-04-wallet-list-mobile.png)
- Wallet detail at 1440 px and 390 px. [Desktop frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6451-13405), [mobile frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6453-8588), [local desktop render](.references/module-04-wallet-detail-desktop.png), [local mobile render](.references/module-04-wallet-detail-mobile.png)
- Wallet form. The approved flow uses its own route and includes the optional description from FR-09. The demo artwork's accent selector and sample transactions are outside the Wallet form and empty-activity criteria. [Form frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6170-45279), [local form render](.references/module-04-wallet-form-desktop.png)

## 2. Beneficiaries and Split Rules

The mobile Split Rules request through the newly connected MCP session still returned the Starter quota error. Local renders use the same saved project as the Wallet frames.

- Beneficiary form and detail at 390 px. The bank lookup step shows the verified name before saving. The mobile web form includes the required Beneficiary name and makes the password confirmation a separate step. [Form frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6490-14826), [detail frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6490-15005), [local form render](.references/module-04-beneficiary-form-mobile.png), [local detail render](.references/module-04-beneficiary-detail-mobile.png)
- Split Rules list at 390 px and 1440 px. It uses the reference's allocation summary and status filters. The assessment shows the saved percentages and fixed amounts. Salary receipt values and history become available with their owning modules. [Mobile frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6334-11769), [desktop frame](https://www.figma.com/design/GiALlWNgyRYVlFl7jQZKp7/PaySplit--Copy-?node-id=6057-29667), [local mobile render](.references/module-04-split-rules-mobile.png), [local desktop render](.references/module-04-split-rules-desktop.png)

## 3. Mobile navigation and comparison

The mobile Destinations and Split Rules pages use the Figma bottom navigation pattern with the customer routes available in Module 4. The Home icon comes from node `6334:12179`. Destinations uses nodes `6330:11649` and `6334:12191`. Split Rules uses nodes `6330:11344` and `6334:12129`. The 2× PNG exports are used at the original 24 px size. [Navigation assets](../../apps/web/public/customer/navigation)

The comparison keeps the web controls and uses valid test data. The saved Figma reference includes a native status bar, sample financial activity, and later-module destinations such as History. Compare the two at the same width. [Wallet desktop](.references/module-04-wallet-detail-desktop-comparison.png), [Wallet mobile](.references/module-04-wallet-detail-mobile-comparison.png), [Beneficiary mobile](.references/module-04-beneficiary-form-mobile-comparison.png), [Split Rules desktop](.references/module-04-split-rules-desktop-comparison.png), [Split Rules mobile](.references/module-04-split-rules-mobile-comparison.png)
