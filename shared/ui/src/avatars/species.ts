// 动物头像物种表（Canvas 2D 手绘，ADR-0025）——纯数据，加动物 = 加一行。
//
// 毛色跟动物走；bot 的 color 只作氛围色（底板混色），不染毛。
// extras 是画家认识的专属特征钩子（鹿角 / 狮鬃 / 虎纹 / 鸟喙…），见 painter.tsx。

export type EarStyle = "round" | "pointy" | "long" | "small" | "floppy" | "tuft" | "none"

export type ExtraHook =
  | "fox-cheeks"
  | "hamster-cheeks"
  | "squirrel-cheeks"
  | "monkey-face"
  | "ferret-mask"
  | "penguin-face"
  | "owl-rings"
  | "tiger-stripes"
  | "cow-patch"
  | "cow-horns"
  | "deer-antlers"
  | "deer-spots"
  | "sheep-wool"
  | "hedgehog-spikes"
  | "lion-mane"
  | "pig-snout"
  | "beaver-teeth"
  | "seal-whiskers"
  | "chick-tuft"
  | "parrot-crest"
  | "bird-bill"
  | "bird-bill-wide"
  | "bird-bill-hook"

export type MouthStyle = "omega" | "smile" | "none"

export interface Species {
  /** 主体毛色（头部圆） */
  fur: string
  /** 深色：眼线 / 鼻 / 耳尖等重色 */
  dark: string
  /** 浅色：耳内 / 口鼻 / 脸颊斑 */
  light: string
  ears: EarStyle
  /** 鼻色；缺省 dark */
  nose?: string
  /** 嘴型；缺省 smile（鸟类由 bill 替代） */
  mouth?: MouthStyle
  /** 腮红；缺省淡粉 */
  blush?: string
  /** 底板基色；缺省深灰（白毛动物靠深底对比） */
  plate?: string
  extras?: ExtraHook[]
}

export const SPECIES = {
  cat: { fur: "#9BA3AD", dark: "#4E5560", light: "#F6EDDF", ears: "pointy", mouth: "omega" },
  dog: { fur: "#E2AC63", dark: "#8C5B2B", light: "#FBF0DC", ears: "pointy", mouth: "omega" },
  bear: { fur: "#A8764E", dark: "#5E3D22", light: "#D9B08C", ears: "round", mouth: "smile" },
  rabbit: { fur: "#EFEAE2", dark: "#8C8578", light: "#F6C6C6", ears: "long", plate: "#3E5C50" },
  fox: { fur: "#E8873F", dark: "#7A3E17", light: "#FFF3E0", ears: "pointy", extras: ["fox-cheeks"] },
  hamster: { fur: "#E5B878", dark: "#9C6B35", light: "#FBF0DC", ears: "small", extras: ["hamster-cheeks"] },
  capybara: { fur: "#AC8459", dark: "#6B4E2E", light: "#D9BC8F", ears: "small" },
  otter: { fur: "#9C7B5B", dark: "#5E4630", light: "#EAD7BC", ears: "small" },
  pig: { fur: "#F2B8C6", dark: "#C9788F", light: "#F9D9E1", ears: "floppy", extras: ["pig-snout"], blush: "#E88AA4" },
  deer: { fur: "#C68B5B", dark: "#7A5230", light: "#F2E2C8", ears: "long", extras: ["deer-antlers", "deer-spots"] },
  sheep: { fur: "#C9B49E", dark: "#7A6B58", light: "#F2EEE6", ears: "small", extras: ["sheep-wool"] },
  alpaca: { fur: "#E8DCC8", dark: "#A89880", light: "#F6EFE0", ears: "long", extras: ["sheep-wool"] },
  cow: { fur: "#EFEAE4", dark: "#43434B", light: "#F2C9CF", ears: "small", nose: "#C98898", extras: ["cow-patch", "cow-horns"] },
  squirrel: { fur: "#C98A4B", dark: "#7A4E24", light: "#F2E2C8", ears: "pointy", extras: ["squirrel-cheeks"] },
  tiger: { fur: "#E89A4B", dark: "#4A3320", light: "#FBE8C8", ears: "round", extras: ["tiger-stripes"] },
  lion: { fur: "#D9A45B", dark: "#8C5B2B", light: "#F7E3C0", ears: "round", extras: ["lion-mane"] },
  hedgehog: { fur: "#E5C296", dark: "#6B4E2E", light: "#F7E3C0", ears: "small", extras: ["hedgehog-spikes"] },
  seal: { fur: "#A9B8C4", dark: "#4E5E6C", light: "#DCE4EA", ears: "none", extras: ["seal-whiskers"], blush: "#8FA8B8" },
  beaver: { fur: "#8C6844", dark: "#54391F", light: "#D9BC8F", ears: "small", extras: ["beaver-teeth"] },
  "guinea-pig": { fur: "#D9A96B", dark: "#8C5B2B", light: "#F7E8D0", ears: "small" },
  chinchilla: { fur: "#B5AFC2", dark: "#6B6579", light: "#EFEBF4", ears: "round" },
  ferret: { fur: "#EFE6D2", dark: "#6B5138", light: "#FFF8EC", ears: "small", extras: ["ferret-mask"] },
  monkey: { fur: "#A9835C", dark: "#6B4E2E", light: "#F2D9B8", ears: "round", extras: ["monkey-face"] },
  chick: { fur: "#F7CE46", dark: "#8C6B1F", light: "#FBE38A", ears: "none", extras: ["bird-bill", "chick-tuft"] },
  duck: { fur: "#F2DE6B", dark: "#8C7B1F", light: "#FBEF9E", ears: "none", extras: ["bird-bill-wide"] },
  penguin: { fur: "#4A5568", dark: "#2E3742", light: "#FFFFFF", ears: "none", nose: "#F2A93B", extras: ["penguin-face", "bird-bill"] },
  owl: { fur: "#A9835C", dark: "#6B4E2E", light: "#F2E2C8", ears: "tuft", extras: ["owl-rings", "bird-bill-hook"] },
  parrot: { fur: "#E85D5D", dark: "#A83A3A", light: "#F7C848", ears: "none", nose: "#F7C848", extras: ["parrot-crest", "bird-bill-hook"] },
  goose: { fur: "#F2EEE6", dark: "#8C8578", light: "#F2A93B", ears: "none", nose: "#F2A93B", extras: ["bird-bill-wide"], plate: "#4E6E5C" },
} satisfies Record<string, Species>

export type OwEntity = keyof typeof SPECIES

export const OW_ENTITIES = Object.keys(SPECIES) as OwEntity[]
