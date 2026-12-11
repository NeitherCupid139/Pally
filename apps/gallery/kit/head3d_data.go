package kit

// [INPUT]: 数据由旧 agent-head-characters.ts 经 Bun 求值生成（13 款造型：轮廓路径、部件配色、Z 错落、光泽、表面细节与顶部开口）
// [INPUT]: 轮廓源自 open-bot-avatar（MIT License, Dominik Scholz），保留归属
// [OUTPUT]: 提供 h3Characters 角色数据表与 h3CharacterSpec 查询
// [POS]: gallery/kit 的 AgentHead3D 本体数据地基
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

type h3Eyes struct{ X, Y, Spacing, Scale float64 }
type h3Detail struct {
	PartIdx        int
	D              string
	Fill           string
	Stroke         string
	StrokeWidth    float64
	HasStrokeWidth bool
	Attach         string
	Anchor         *[2]float64
}
type h3TopOpening struct {
	PartIdx                                            int
	Cx, Y, Rx, Rz                                      float64
	RimColor, InnerWallColor, FillColor, FillHighlight string
	RimThickness                                       float64
	RecessY                                            float64
	HasRecess                                          bool
	AboveParts                                         []int
}
type h3Character struct {
	ID, Label, Name, Color, EyeColor string
	PartColors                       []string
	PartZOffsets                     []float64
	Gloss                            float64
	HasGloss                         bool
	FaceScale                        float64
	HasFaceScale                     bool
	ForceInflate                     bool
	PartForceInflate                 []int
	TopOpenings                      []h3TopOpening
	Details                          []h3Detail
	BodyPath                         string
	Eyes                             h3Eyes
}

var h3Characters = []h3Character{
	{
		ID: "plant", Label: "\u76c6\u683d", Name: "Plant", Color: "#df6e3d", EyeColor: "",
		PartColors: []string{"#2f9d55", "#43c46b", "#2fae5e", "#ee8b58", "#df6e3d"}, PartZOffsets: nil,
		Gloss: 0.48, HasGloss: true, FaceScale: 0.88, HasFaceScale: true, ForceInflate: false, PartForceInflate: nil,
		TopOpenings: []h3TopOpening{
			{PartIdx: 3, Cx: 50, Y: 44.6, Rx: 26.8, Rz: 26.8, RimColor: "#f39d6d", InnerWallColor: "#7c3214", FillColor: "#54321c", FillHighlight: "#7a4c2d", RimThickness: 3.6, RecessY: 1.5, HasRecess: true, AboveParts: []int{0, 1, 2}},
		},
		Details: []h3Detail{
			{PartIdx: 1, D: "M47 35Q34 32 23 24", Fill: "", Stroke: "rgba(18,92,42,0.45)", StrokeWidth: 1.5, HasStrokeWidth: true, Attach: "front", Anchor: nil},
			{PartIdx: 2, D: "M53 31Q67 25 78 15", Fill: "", Stroke: "rgba(16,84,38,0.45)", StrokeWidth: 1.5, HasStrokeWidth: true, Attach: "front", Anchor: nil},
			{PartIdx: 4, D: "M20 56H80V60.5H20Z", Fill: "rgba(92,32,12,0.22)", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "wrap", Anchor: nil},
			{PartIdx: 4, D: "M20 60.5H80V63.8H20Z", Fill: "rgba(255,232,202,0.52)", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "wrap", Anchor: nil},
		},
		BodyPath: "M49.5 19H50.5A3 3 0 0 1 53.5 22V46H46.5V22A3 3 0 0 1 49.5 19ZM49 38C36 41 22.5 36 17.6 23.4A1.4 1.4 0 0 1 18.4 21.6C29 17.5 41.5 21.5 49 34ZM51 30C57 14.5 72 8.5 82.6 11.8A1.4 1.4 0 0 1 83.5 13.4C80.5 27.5 66 35.5 51 34ZM24 44H76A4 4 0 0 1 80 48V54A4 4 0 0 1 76 58H24A4 4 0 0 1 20 54V48A4 4 0 0 1 24 44ZM24 56H76L71 84C70.4 87.5 68 90 64.5 90H35.5C32 90 29.6 87.5 29 84Z",
		Eyes:     h3Eyes{X: 50, Y: 74.5, Spacing: 15.5, Scale: 1},
	},
	{
		ID: "book", Label: "\u4e66\u672c", Name: "Book", Color: "#c07a47", EyeColor: "",
		PartColors: []string{"#c07a47", "#f8efdc", "#e11d48"}, PartZOffsets: []float64{0, -1.6, -1.2},
		Gloss: 0.45, HasGloss: true, FaceScale: 1.02, HasFaceScale: true, ForceInflate: true, PartForceInflate: nil,
		Details: []h3Detail{
			{PartIdx: 0, D: "M30 16V84", Fill: "", Stroke: "rgba(86,42,16,0.34)", StrokeWidth: 2, HasStrokeWidth: true, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M32.5 16V84", Fill: "", Stroke: "rgba(255,236,210,0.28)", StrokeWidth: 1, HasStrokeWidth: true, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M39.5 21H67.5Q71 21 71 24.5V75.5Q71 79 67.5 79H39.5Q36 79 36 75.5V24.5Q36 21 39.5 21Z", Fill: "", Stroke: "rgba(255,232,196,0.32)", StrokeWidth: 1.3, HasStrokeWidth: true, Attach: "front", Anchor: nil},
			{PartIdx: 1, D: "M77 25V75M80 25V75", Fill: "", Stroke: "rgba(180,148,110,0.45)", StrokeWidth: 1, HasStrokeWidth: true, Attach: "front", Anchor: nil},
		},
		BodyPath: "M26 14H72A6 6 0 0 1 78 20V80A6 6 0 0 1 72 86H26C21.5 86 18 82.5 18 78V22C18 17.5 21.5 14 26 14ZM73 18H80.5A3 3 0 0 1 83.5 21V79A3 3 0 0 1 80.5 82H73ZM56 82H64V93.5L60 90L56 93.5Z",
		Eyes:     h3Eyes{X: 52, Y: 50, Spacing: 17, Scale: 1.08},
	},
	{
		ID: "mug", Label: "\u5496\u5561\u676f", Name: "Mug", Color: "#ea7b3c", EyeColor: "",
		PartColors: []string{"#ea7b3c", "#f3a847"}, PartZOffsets: nil,
		Gloss: 0.72, HasGloss: true, FaceScale: 1.04, HasFaceScale: true, ForceInflate: false, PartForceInflate: nil,
		TopOpenings: []h3TopOpening{
			{PartIdx: 0, Cx: 42, Y: 20.8, Rx: 27.2, Rz: 27.2, RimColor: "#f7a46c", InnerWallColor: "#7c3214", FillColor: "#4a220e", FillHighlight: "#a86434", RimThickness: 3.4, RecessY: 2.8, HasRecess: true, AboveParts: nil},
		},
		Details: []h3Detail{
			{PartIdx: 0, D: "M15 26H69", Fill: "", Stroke: "rgba(255,244,230,0.34)", StrokeWidth: 1.8, HasStrokeWidth: true, Attach: "wrap", Anchor: nil},
		},
		BodyPath: "M22 20H62C67 20 70 23 70 28V72C70 80 64 86 56 86H28C20 86 14 80 14 72V28C14 23 17 20 22 20ZM68 36C80 34 87 42 87 53C87 64 80 72 68 70ZM69 45L69 61C75.5 62 79 58.5 79 53C79 47.5 76 44 69 45Z",
		Eyes:     h3Eyes{X: 42, Y: 55, Spacing: 16, Scale: 1.14},
	},
	{
		ID: "bulb", Label: "\u706f\u6ce1", Name: "Lightbulb", Color: "#fbbf24", EyeColor: "",
		PartColors: []string{"#fbbf24", "#94a3b8", "#64748b"}, PartZOffsets: nil,
		Gloss: 0.78, HasGloss: true, FaceScale: 1.06, HasFaceScale: true, ForceInflate: false, PartForceInflate: nil,
		Details: []h3Detail{
			{PartIdx: 1, D: "M36 72H64M37 76H63", Fill: "", Stroke: "rgba(51,65,85,0.38)", StrokeWidth: 1.8, HasStrokeWidth: true, Attach: "wrap", Anchor: nil},
		},
		BodyPath: "M36 72V66C36 60 18 55 18 40A32 32 0 0 1 82 40C82 55 64 60 64 66V72ZM36 68H64V77A4 4 0 0 1 60 81H40A4 4 0 0 1 36 77ZM43 78H57V84A4 4 0 0 1 53 88H47A4 4 0 0 1 43 84Z",
		Eyes:     h3Eyes{X: 50, Y: 41, Spacing: 17, Scale: 1.2},
	},
	{
		ID: "cactus", Label: "\u4ed9\u4eba\u638c", Name: "Cactus", Color: "#22c55e", EyeColor: "",
		PartColors: []string{"#22c55e", "#16a34a", "#16a34a", "#f472b6"}, PartZOffsets: []float64{0, 0, 0, 2.5},
		Gloss: 0.42, HasGloss: true, FaceScale: 0.94, HasFaceScale: true, ForceInflate: false, PartForceInflate: []int{3},
		Details: []h3Detail{
			{PartIdx: 0, D: "M40 22V84M60 22V84", Fill: "", Stroke: "rgba(12,92,42,0.18)", StrokeWidth: 2, HasStrokeWidth: true, Attach: "wrap", Anchor: nil},
			{PartIdx: 3, D: "M47 12.5A3 3 0 1 0 53 12.5A3 3 0 1 0 47 12.5Z", Fill: "#fde047", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: &[2]float64{50, 12.5}},
			{PartIdx: 3, D: "M48.6 12.5A1.4 1.4 0 1 0 51.4 12.5A1.4 1.4 0 1 0 48.6 12.5Z", Fill: "#f59e0b", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: &[2]float64{50, 12.5}},
		},
		BodyPath: "M50 16C62 16 70 25 70 36V78C70 84 65 88 59 88H41C35 88 30 84 30 78V36C30 25 38 16 50 16ZM19 35C23.5 35 27 38.5 27 43V56H33V68H22C15.5 68 11 63.5 11 57V43C11 38.5 14.5 35 19 35ZM81 29C85.5 29 89 32.5 89 37V51C89 57.5 84.5 62 78 62H67V50H73V37C73 32.5 76.5 29 81 29ZM48.53 8.35C45.80 3.09 54.20 3.09 52.59 8.94C57.65 5.60 60.25 13.59 54.18 13.86C58.93 17.64 52.13 22.58 50.00 16.90C47.87 22.58 41.07 17.64 45.82 13.86C39.75 13.59 42.35 5.60 47.41 8.94L48.53 8.35Z",
		Eyes:     h3Eyes{X: 50, Y: 53, Spacing: 16, Scale: 1.05},
	},
	{
		ID: "camera", Label: "\u76f8\u673a", Name: "Camera", Color: "#475569", EyeColor: "#fffdf8",
		PartColors: []string{"#475569", "#cbd5e1", "#fb7185", "#1e293b"}, PartZOffsets: []float64{0, 0.2, 0.2, 6.5},
		Gloss: 0.68, HasGloss: true, FaceScale: 0.96, HasFaceScale: true, ForceInflate: true, PartForceInflate: nil,
		Details: []h3Detail{
			{PartIdx: 0, D: "M16 41H21Q25 41 25 45V70Q25 74 21 74H16Q12 74 12 70V45Q12 41 16 41Z", Fill: "rgba(15,23,42,0.28)", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M76 43A3 3 0 1 0 82 43A3 3 0 1 0 76 43Z", Fill: "#fb7185", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 1, D: "M46.2 24H53.8Q56 24 56 26.2V29.3Q56 31.5 53.8 31.5H46.2Q44 31.5 44 29.3V26.2Q44 24 46.2 24Z", Fill: "#334155", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 1, D: "M67.8 28H76.2Q78 28 78 29.8V31.2Q78 33 76.2 33H67.8Q66 33 66 31.2V29.8Q66 28 67.8 28Z", Fill: "#94a3b8", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 3, D: "M29.5 57A20.5 20.5 0 1 0 70.5 57A20.5 20.5 0 1 0 29.5 57Z", Fill: "", Stroke: "rgba(226,232,240,0.52)", StrokeWidth: 2, HasStrokeWidth: true, Attach: "front", Anchor: nil},
			{PartIdx: 3, D: "M32.8 57A17.2 17.2 0 1 0 67.2 57A17.2 17.2 0 1 0 32.8 57Z", Fill: "#0f172a", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 3, D: "M33.5 57A16.5 16.5 0 1 0 66.5 57A16.5 16.5 0 1 0 33.5 57Z", Fill: "", Stroke: "rgba(56,189,248,0.32)", StrokeWidth: 1.2, HasStrokeWidth: true, Attach: "front", Anchor: nil},
		},
		BodyPath: "M17 34H83C87.5 34 91 37.5 91 42V73C91 77.5 87.5 81 83 81H17C12.5 81 9 77.5 9 73V42C9 37.5 12.5 34 17 34ZM16 33H36L40 22.5C41 20.5 42.5 19.5 44.5 19.5H55.5C57.5 19.5 59 20.5 60 22.5L64 33H84C87.5 33 90 35.5 90 38.5V40.5H10V38.5C10 35.5 12.5 33 16 33ZM20 29.5C20 27.5 21.5 26.5 23.5 26.5H27.5C29.5 26.5 31 27.5 31 29.5V34H20ZM28.5 57A21.5 21.5 0 1 1 71.5 57A21.5 21.5 0 1 1 28.5 57Z",
		Eyes:     h3Eyes{X: 50, Y: 57, Spacing: 15.5, Scale: 1.02},
	},
	{
		ID: "alarm", Label: "\u95f9\u949f", Name: "Alarm", Color: "#ef4444", EyeColor: "",
		PartColors: []string{"#ef4444", "#fbbf24", "#fbbf24", "#cbd5e1", "#f59e0b", "#f59e0b"}, PartZOffsets: []float64{0, -1.5, -1.5, -1, -1, -1},
		Gloss: 0.68, HasGloss: true, FaceScale: 1.04, HasFaceScale: true, ForceInflate: true, PartForceInflate: nil,
		Details: []h3Detail{
			{PartIdx: 0, D: "M26 55A24 24 0 1 0 74 55A24 24 0 1 0 26 55Z", Fill: "#fff7ed", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M26 55A24 24 0 1 0 74 55A24 24 0 1 0 26 55Z", Fill: "", Stroke: "rgba(185,28,28,0.22)", StrokeWidth: 1.8, HasStrokeWidth: true, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M48.5 35A1.5 1.5 0 1 0 51.5 35A1.5 1.5 0 1 0 48.5 35ZM48.5 75A1.5 1.5 0 1 0 51.5 75A1.5 1.5 0 1 0 48.5 75ZM28.5 55A1.5 1.5 0 1 0 31.5 55A1.5 1.5 0 1 0 28.5 55ZM68.5 55A1.5 1.5 0 1 0 71.5 55A1.5 1.5 0 1 0 68.5 55Z", Fill: "rgba(120,53,15,0.36)", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
		},
		BodyPath: "M50 24A31 31 0 1 1 49.99 24ZM20 17C26 11 35 12 39 18L22 35C16 31 14 23 20 17ZM80 17C86 23 84 31 78 35L61 18C65 12 74 11 80 17ZM47 13H53A3 3 0 0 1 56 16V26H44V16A3 3 0 0 1 47 13ZM27 77L36 81L31 90C29.5 92.5 26 92.5 24 90.5C22 88.5 22.5 85 24 82.5ZM73 77L76 82.5C77.5 85 78 88.5 76 90.5C74 92.5 70.5 92.5 69 90L64 81Z",
		Eyes:     h3Eyes{X: 50, Y: 55, Spacing: 18, Scale: 1.15},
	},
	{
		ID: "rocket", Label: "\u706b\u7bad", Name: "Rocket", Color: "#dbe6f5", EyeColor: "",
		PartColors: []string{"#dbe6f5", "#ef4444", "#475569", "#ef4444", "#ef4444", "#fb923c"}, PartZOffsets: nil,
		Gloss: 0.72, HasGloss: true, FaceScale: 0.94, HasFaceScale: true, ForceInflate: false, PartForceInflate: nil,
		Details: []h3Detail{
			{PartIdx: 0, D: "M32.8 48A17.2 17.2 0 1 0 67.2 48A17.2 17.2 0 1 0 32.8 48Z", Fill: "#38bdf8", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: &[2]float64{50, 48}},
			{PartIdx: 0, D: "M32.8 48A17.2 17.2 0 1 0 67.2 48A17.2 17.2 0 1 0 32.8 48Z", Fill: "", Stroke: "#64748b", StrokeWidth: 2.4, HasStrokeWidth: true, Attach: "front", Anchor: &[2]float64{50, 48}},
		},
		BodyPath: "M33.5 26H66.5C69.6 31.5 71 37.5 71 44V69H29V44C29 37.5 30.4 31.5 33.5 26ZM46 10C48 8.5 52 8.5 54 10C60.2 14.5 64.8 20.2 67.2 27.2H32.8C35.2 20.2 39.8 14.5 46 10ZM29.5 68H70.5V71C70.5 74.8 67.5 77.5 63.5 77.5H36.5C32.5 77.5 29.5 74.8 29.5 71ZM65 50L70.5 52C79 57 87 68 87 81C87 85.5 84 88 80.5 86.5L65 76ZM35 76L19.5 86.5C16 88 13 85.5 13 81C13 68 21 57 29.5 52L35 50ZM41 75H59C60 83 56 89 50 92C44 89 40 83 41 75Z",
		Eyes:     h3Eyes{X: 50, Y: 48, Spacing: 15, Scale: 1.05},
	},
	{
		ID: "headphones", Label: "\u8033\u673a", Name: "Headphones", Color: "#38bdf8", EyeColor: "",
		PartColors: []string{"#38bdf8", "#2563eb", "#f43f5e", "#f43f5e"}, PartZOffsets: nil,
		Gloss: 0.66, HasGloss: true, FaceScale: 1.04, HasFaceScale: true, ForceInflate: false, PartForceInflate: nil,
		Details: []h3Detail{
			{PartIdx: 2, D: "M17 52H17Q20 52 20 55V68Q20 71 17 71H17Q14 71 14 68V55Q14 52 17 52Z", Fill: "rgba(255,235,240,0.3)", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 3, D: "M83 52H83Q86 52 86 55V68Q86 71 83 71H83Q80 71 80 68V55Q80 52 83 52Z", Fill: "rgba(255,235,240,0.3)", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M28 60A22 22 0 1 0 72 60A22 22 0 1 0 28 60Z", Fill: "rgba(224,242,254,0.22)", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
		},
		BodyPath: "M50 32A28 28 0 1 1 49.99 32ZM14 54C14 28 29 12 50 12C71 12 86 28 86 54V66C86 73 81 78 75 78H72V44H76C74 29 64 21 50 21C36 21 26 29 24 44H28V78H25C19 78 14 73 14 66ZM15 47H23A5 5 0 0 1 28 52V71A5 5 0 0 1 23 76H15A5 5 0 0 1 10 71V52A5 5 0 0 1 15 47ZM77 47H85A5 5 0 0 1 90 52V71A5 5 0 0 1 85 76H77A5 5 0 0 1 72 71V52A5 5 0 0 1 77 47Z",
		Eyes:     h3Eyes{X: 50, Y: 60, Spacing: 17, Scale: 1.1},
	},
	{
		ID: "console", Label: "\u638c\u673a", Name: "Console", Color: "#8b5cf6", EyeColor: "",
		PartColors: []string{"#8b5cf6"}, PartZOffsets: nil,
		Gloss: 0.62, HasGloss: true, FaceScale: 0.94, HasFaceScale: true, ForceInflate: false, PartForceInflate: nil,
		Details: []h3Detail{
			{PartIdx: 0, D: "M20.6 43H28.4Q30 43 30 44.6V45.199999999999996Q30 46.8 28.4 46.8H20.6Q19 46.8 19 45.199999999999996V44.6Q19 43 20.6 43ZM24.200000000000003 39.4H24.8Q26.400000000000002 39.4 26.400000000000002 41V48.8Q26.400000000000002 50.4 24.8 50.4H24.200000000000003Q22.6 50.4 22.6 48.8V41Q22.6 39.4 24.200000000000003 39.4Z", Fill: "rgba(30,20,58,0.48)", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M73.7 40.5A2.3 2.3 0 1 0 78.3 40.5A2.3 2.3 0 1 0 73.7 40.5Z", Fill: "#fbbf24", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M78.7 45.5A2.3 2.3 0 1 0 83.3 45.5A2.3 2.3 0 1 0 78.7 45.5Z", Fill: "#f43f5e", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M73.7 50.5A2.3 2.3 0 1 0 78.3 50.5A2.3 2.3 0 1 0 73.7 50.5Z", Fill: "#34d399", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M68.7 45.5A2.3 2.3 0 1 0 73.3 45.5A2.3 2.3 0 1 0 68.7 45.5Z", Fill: "#38bdf8", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
		},
		BodyPath: "M28 22C38 20 44 23 50 23C56 23 62 20 72 22C84 24 90 34 91 48C92 62 91 76 82 80C75 83 69 78 66 72C63 67 58 66 50 66C42 66 37 67 34 72C31 78 25 83 18 80C9 76 8 62 9 48C10 34 16 24 28 22Z",
		Eyes:     h3Eyes{X: 50, Y: 44, Spacing: 15, Scale: 1.05},
	},
	{
		ID: "trophy", Label: "\u5956\u676f", Name: "Trophy", Color: "#f59e0b", EyeColor: "",
		PartColors: []string{"#f59e0b", "#fbbf24", "#fbbf24", "#d97706", "#92400e"}, PartZOffsets: nil,
		Gloss: 0.82, HasGloss: true, FaceScale: 1.02, HasFaceScale: true, ForceInflate: false, PartForceInflate: nil,
		TopOpenings: []h3TopOpening{
			{PartIdx: 0, Cx: 50, Y: 16.8, Rx: 28.2, Rz: 28.2, RimColor: "#fde047", InnerWallColor: "#92400e", FillColor: "#b45309", FillHighlight: "#d97706", RimThickness: 3, RecessY: 2.4, HasRecess: true, AboveParts: nil},
		},
		Details: []h3Detail{
			{PartIdx: 0, D: "M21 21H79", Fill: "", Stroke: "rgba(255,250,220,0.42)", StrokeWidth: 2, HasStrokeWidth: true, Attach: "wrap", Anchor: nil},
			{PartIdx: 4, D: "M41 79.5H59Q61 79.5 61 81.5V83Q61 85 59 85H41Q39 85 39 83V81.5Q39 79.5 41 79.5Z", Fill: "#fbbf24", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
		},
		BodyPath: "M26 16H74C77 16 79 18.5 79 22V38C79 54 67 66 50 66C33 66 21 54 21 38V22C21 18.5 23 16 26 16ZM23 23C12 23 8 30 9 39C10 47 16 52 24 52V45C19 45 16 42 15.5 38C15 33 17.5 30 23 30ZM77 23C88 23 92 30 91 39C90 47 84 52 76 52V45C81 45 84 42 84.5 38C85 33 82.5 30 77 30ZM44 63H56V78H44ZM32 76H68A5 5 0 0 1 73 81V84A4 4 0 0 1 69 88H31A4 4 0 0 1 27 84V81A5 5 0 0 1 32 76Z",
		Eyes:     h3Eyes{X: 50, Y: 42, Spacing: 17, Scale: 1.1},
	},
	{
		ID: "apple", Label: "\u82f9\u679c", Name: "Apple", Color: "#e11d48", EyeColor: "",
		PartColors: []string{"#e11d48", "#854d0e", "#22c55e"}, PartZOffsets: nil,
		Gloss: 0.76, HasGloss: true, FaceScale: 1.08, HasFaceScale: true, ForceInflate: false, PartForceInflate: nil,
		Details: []h3Detail{
			{PartIdx: 2, D: "M55 23Q63 18 71 14.5", Fill: "", Stroke: "rgba(16,96,42,0.4)", StrokeWidth: 1.3, HasStrokeWidth: true, Attach: "front", Anchor: nil},
		},
		BodyPath: "M50 30C58 23 72 24 80 34C87 43 87 60 80 73C74 84 64 90 56 89C53 88.6 51.5 87.5 50 87.5C48.5 87.5 47 88.6 44 89C36 90 26 84 20 73C13 60 13 43 20 34C28 24 42 23 50 30ZM48 16C48 13.5 52 13.5 52.5 16L53.5 31H47.5ZM52 24C57 13 68 10 75 13C72 23 62 27 52 25Z",
		Eyes:     h3Eyes{X: 50, Y: 57, Spacing: 18, Scale: 1.15},
	},
	{
		ID: "tv", Label: "\u5c0f\u7535\u89c6", Name: "TV", Color: "#6366f1", EyeColor: "#fffdf8",
		PartColors: []string{"#6366f1", "#94a3b8", "#94a3b8", "#f59e0b", "#f59e0b"}, PartZOffsets: nil,
		Gloss: 0.64, HasGloss: true, FaceScale: 1.06, HasFaceScale: true, ForceInflate: true, PartForceInflate: nil,
		Details: []h3Detail{
			{PartIdx: 0, D: "M33 36H61Q70 36 70 45V67Q70 76 61 76H33Q24 76 24 67V45Q24 36 33 36Z", Fill: "#1e1b4b", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M33.5 38.5H60.5Q67.5 38.5 67.5 45.5V66.5Q67.5 73.5 60.5 73.5H33.5Q26.5 73.5 26.5 66.5V45.5Q26.5 38.5 33.5 38.5Z", Fill: "#312e81", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M74.6 45A3.4 3.4 0 1 0 81.4 45A3.4 3.4 0 1 0 74.6 45Z", Fill: "#fbbf24", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M74.6 55.5A3.4 3.4 0 1 0 81.4 55.5A3.4 3.4 0 1 0 74.6 55.5Z", Fill: "#f472b6", Stroke: "", StrokeWidth: 0, HasStrokeWidth: false, Attach: "front", Anchor: nil},
			{PartIdx: 0, D: "M75 64H81M75 68H81", Fill: "", Stroke: "rgba(224,231,255,0.45)", StrokeWidth: 1.5, HasStrokeWidth: true, Attach: "front", Anchor: nil},
		},
		BodyPath: "M24 28H76C84 28 89 33 89 41V71C89 79 84 84 76 84H24C16 84 11 79 11 71V41C11 33 16 28 24 28ZM32 12C33.5 10.5 36.5 11 38 13L48 29H41L31.5 16C30.5 14.5 30.8 13 32 12ZM68 12C69.2 13 69.5 14.5 68.5 16L59 29H52L62 13C63.5 11 66.5 10.5 68 12ZM25 82H36V88A3 3 0 0 1 33 91H28A3 3 0 0 1 25 88ZM64 82H75V88A3 3 0 0 1 72 91H67A3 3 0 0 1 64 88Z",
		Eyes:     h3Eyes{X: 47, Y: 56, Spacing: 16, Scale: 1.05},
	},
}

// h3CharacterSpec 按 id 查角色（未命中回退首款）。
func h3CharacterSpec(id string) h3Character {
	for _, c := range h3Characters {
		if c.ID == id {
			return c
		}
	}
	return h3Characters[0]
}
