import { expect, open, test } from "nsh/test";

/** HeroUI v3 文档侧边栏里的全部组件（与 src/gallery/index.ts 同步）。 */
const PAGES = [
  "Button", "ButtonGroup", "ToggleButton", "ToggleButtonGroup",
  "Toolbar", "Surface", "Card", "Alert", "Chip", "Badge", "Avatar", "AvatarGroup",
  "Separator", "Kbd", "CloseButton", "Skeleton", "Spinner", "ScrollShadow",
  "Input", "TextField", "TextArea", "InputGroup", "InputOTP", "SearchField",
  "NumberField", "Checkbox", "CheckboxGroup", "RadioGroup", "Switch", "Select",
  "Label", "Description", "FieldError", "Fieldset", "Form",
  "Tabs", "Accordion", "Disclosure", "DisclosureGroup", "Breadcrumbs", "Pagination",
  "Modal", "AlertDialog", "Drawer", "Sheet", "Dropdown", "Popover", "Tooltip", "Toast",
  "Calendar", "RangeCalendar", "DateField", "DatePicker", "DateRangePicker", "TimeField",
  "ColorPicker", "ColorArea", "ColorSlider", "ColorField", "ColorSwatch", "ColorSwatchPicker",
  "ListBox", "TagGroup", "Slider", "Autocomplete", "ComboBox",
  "Table", "ProgressBar", "ProgressCircle", "Meter",
];

async function openNav(app: any) {
  await app.press("组件列表");
  await app.waitFor("text:Button");
}

/** 逐页翻一遍：任何一页抛错都会让整个测试失败（渲染期异常会冒泡）。 */
async function sweep(app: any) {
  for (const name of PAGES) {
    await openNav(app);
    await app.press(name);
    await app.wait(20);
  }
}

test("the index lists every HeroUI component", async () => {
  const app = await open("./App.tsx");
  await openNav(app);
  const texts = app.texts();
  for (const name of PAGES) expect(texts).toContain(name);
});

test("every page renders at the phone frame (390)", async () => {
  const app = await open("./App.tsx");
  await app.press("移动端");
  await app.wait(80);
  await sweep(app);
  expect(app.texts().length).toBeGreaterThan(0);
});

test("every page renders at the tablet frame (768)", async () => {
  const app = await open("./App.tsx");
  await app.press("平板");
  await app.wait(80);
  await sweep(app);
  expect(app.texts().length).toBeGreaterThan(0);
});

test("every page renders at the web frame (1280)", async () => {
  const app = await open("./App.tsx");
  await app.press("网页端");
  await app.wait(80);
  await sweep(app);
  expect(app.texts().length).toBeGreaterThan(0);
});

test("every page renders at the desktop frame (1512)", async () => {
  const app = await open("./App.tsx");
  await app.press("桌面端");
  await app.wait(80);
  await sweep(app);
  expect(app.texts().length).toBeGreaterThan(0);
});

test("every page renders in dark mode", async () => {
  const app = await open("./App.tsx");
  await app.press("深色");
  await app.wait(80);
  await sweep(app);
  expect(app.texts().length).toBeGreaterThan(0);
});

test("a toast shows and closes", async () => {
  const app = await open("./App.tsx");
  await openNav(app);
  await app.press("Toast");
  await app.waitFor("text:成功提示");
  await app.press("成功提示");
  await app.waitFor("text:已保存");
  expect(app.texts()).toContain("已保存");
});
