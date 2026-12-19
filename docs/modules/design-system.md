# Custom design system

**Type**: Web · Minor (1 pt) · **Member(s)**: dlippelt

---

## Why we chose it

The pixel-art game needed one consistent look across the menus and the in-game interface. A component library would not have matched that style, so we built our own design system.

---

## How it was implemented

- A color palette in `_variables.scss`.
- Layout mixins (`page`, `window`, `menuWindow`, `scrollbar`) in `_mixins.scss`.
- Typography: Cinzel Decorative for the application title, Cinzel for titles and body text, Lato for buttons, inputs and the HP and MP bars, Crimson Pro for the manual text, and the m6x11plus pixel font for the target numbers.
- lucide-react icons.
- More than 20 reusable components, including Popup, Buttons, ButtonContainers, TextInput, Dropdown, Slider, Checkbox, ErrorText, ErrorPopup, Avatar, PageTitle, Page, SideBar, FriendsList, ChatBox, ChatHistory, ChatTitle and Bar.

---

## Challenges

- **One style for two renderers.** The in-game interface is drawn by React on top of the Phaser canvas, so it uses the same components and palette as the rest of the application.
- **Reuse over copies.** Shared mixins and components keep more than 20 pages consistent without duplicating styles.

**Contributions**

- dlippelt: Palette, mixins, fonts and reusable components (#3, #10, #17).
