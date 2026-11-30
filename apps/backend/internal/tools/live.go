// Live-data tools: health, spend and on-demand location. Each tool is an
// ordinary AgentTool so it crosses the same policy gate and ledger as file
// tools; the host-side ingest endpoints only collect facts, never decide risk.
package tools

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"

	"pally/backend/internal/store"
)

type liveTool struct {
	name        string
	description string
	parameters  map[string]any
	store       *store.Store
	workDir     string
	run         func(map[string]any) (string, error)
}

func (t *liveTool) Name() string                           { return t.name }
func (t *liveTool) Label() string                          { return "" }
func (t *liveTool) ExecutionMode() agent.ToolExecutionMode { return agent.ToolModeSequential }
func (t *liveTool) Schema() ai.ToolSchema {
	return ai.ToolSchema{Name: t.name, Description: t.description, Parameters: t.parameters}
}
func (t *liveTool) Execute(_ context.Context, _ string, raw json.RawMessage, _ agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	args := map[string]any{}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &args); err != nil {
			return agent.AgentToolResult{}, fmt.Errorf("%s 参数无法解析：%w", t.name, err)
		}
	}
	text, err := t.run(args)
	if err != nil {
		return agent.AgentToolResult{}, err
	}
	return agent.AgentToolResult{Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}}}, nil
}

func object(props map[string]any) map[string]any {
	return map[string]any{"type": "object", "properties": props, "additionalProperties": false}
}

// LiveTools builds the health / spend / location toolset.
func LiveTools(st *store.Store, workDir string) []agent.AgentTool {
	now := func() int64 { return time.Now().UnixMilli() }
	out := []agent.AgentTool{
		&liveTool{
			name: "health_import", store: st, workDir: workDir,
			description: "从用户导出的 CSV 导入健康指标（metric,recorded_at,value）；只在用户明确给出内容或工作区内文件时调用。",
			parameters: object(map[string]any{
				"csv":  map[string]any{"type": "string", "description": "CSV 正文"},
				"path": map[string]any{"type": "string", "description": "工作区内的 CSV 路径"},
			}),
			run: func(args map[string]any) (string, error) {
				content, _ := args["csv"].(string)
				if path, _ := args["path"].(string); path != "" {
					if !strings.HasPrefix(path, workDir) {
						return "", fmt.Errorf("CSV 必须位于工作区内")
					}
					data, err := os.ReadFile(path)
					if err != nil {
						return "", err
					}
					content = string(data)
				}
				if strings.TrimSpace(content) == "" {
					return "", fmt.Errorf("CSV 正文为空")
				}
				rows, err := csv.NewReader(strings.NewReader(content)).ReadAll()
				if err != nil || len(rows) < 2 {
					return "", fmt.Errorf("CSV 无法解析")
				}
				imported := 0
				for _, row := range rows[1:] {
					if len(row) < 3 {
						continue
					}
					metric := strings.TrimSpace(row[0])
					at, err1 := strconv.ParseInt(strings.TrimSpace(row[1]), 10, 64)
					value, err2 := strconv.ParseFloat(strings.TrimSpace(row[2]), 64)
					if err1 != nil || err2 != nil {
						continue
					}
					unit := ""
					if len(row) > 3 {
						unit = strings.TrimSpace(row[3])
					}
					if err := st.HealthSampleInsert(store.HealthSample{
						Metric: metric, RecordedAt: at, Value: value, Unit: unit, Source: "csv_import",
					}, now()); err == nil {
						imported++
					}
				}
				return fmt.Sprintf("已导入 %d 条健康样本", imported), nil
			},
		},
		&liveTool{
			name: "mood_check", store: st,
			description: "对照个人 HRV 基线给出三档参考；HRV 不是情绪测量，结论必须带免责声明。",
			parameters:  object(nil),
			run: func(map[string]any) (string, error) {
				rows, err := st.HealthSamples("hrv_sdnn", 60)
				if err != nil || len(rows) == 0 {
					return "没有足够的 HRV 样本，无法给出参考。", nil
				}
				var sum float64
				for _, row := range rows {
					sum += row.Value
				}
				avg := sum / float64(len(rows))
				latest := rows[len(rows)-1].Value
				level := "接近个人基线"
				if latest > avg*1.15 {
					level = "高于个人基线"
				} else if latest < avg*0.85 {
					level = "低于个人基线"
				}
				return fmt.Sprintf("最近 HRV %.1f ms，个人基线 %.1f ms：%s。注：HRV 不是情绪测量，仅供参考。", latest, avg, level), nil
			},
		},
		&liveTool{
			name: "heart_rate_check", store: st,
			description: "对照个人静息心率基线给出三档参考。",
			parameters:  object(nil),
			run: func(map[string]any) (string, error) {
				rows, err := st.HealthSamples("resting_hr", 60)
				if err != nil || len(rows) == 0 {
					return "没有足够的静息心率样本，无法给出参考。", nil
				}
				var sum float64
				for _, row := range rows {
					sum += row.Value
				}
				avg, latest := sum/float64(len(rows)), rows[len(rows)-1].Value
				return fmt.Sprintf("最近静息心率 %.0f bpm，个人基线 %.0f bpm。", latest, avg), nil
			},
		},
		&liveTool{
			name: "sleep_check", store: st,
			description: "对照个人睡眠时长基线给出三档参考。",
			parameters:  object(nil),
			run: func(map[string]any) (string, error) {
				rows, err := st.HealthSamples("sleep_minutes", 30)
				if err != nil || len(rows) == 0 {
					return "没有足够的睡眠样本，无法给出参考。", nil
				}
				var sum float64
				for _, row := range rows {
					sum += row.Value
				}
				avg, latest := sum/float64(len(rows)), rows[len(rows)-1].Value
				return fmt.Sprintf("最近睡眠 %.0f 分钟，个人基线 %.0f 分钟。", latest, avg), nil
			},
		},
		&liveTool{
			name: "spend_log", store: st,
			description: "把用户在会话里给出的账单记一笔；金额必须明确，日期用 YYYY-MM-DD。",
			parameters: object(map[string]any{
				"amount":   map[string]any{"type": "number"},
				"category": map[string]any{"type": "string"},
				"note":     map[string]any{"type": "string"},
				"date":     map[string]any{"type": "string"},
			}),
			run: func(args map[string]any) (string, error) {
				amount, ok := args["amount"].(float64)
				if !ok {
					return "", fmt.Errorf("缺少金额")
				}
				spentAt := now()
				if date, _ := args["date"].(string); date != "" {
					parsed, err := time.ParseInLocation("2006-01-02", date, time.Local)
					if err != nil {
						return "", fmt.Errorf("日期格式非法：%s", date)
					}
					spentAt = parsed.UnixMilli()
				}
				category, _ := args["category"].(string)
				note, _ := args["note"].(string)
				record, err := st.SpendInsert(store.SpendRecord{
					Amount: amount, Category: category, Note: note, SpentAt: spentAt,
				}, now())
				if err != nil {
					return "", err
				}
				return fmt.Sprintf("已记账 %.2f（%s），id=%s", record.Amount, record.Category, record.ID), nil
			},
		},
		&liveTool{
			name: "spend_summary", store: st,
			description: "按分类汇总用户记账记录。",
			parameters:  object(nil),
			run: func(map[string]any) (string, error) {
				rows, err := st.SpendList(500)
				if err != nil || len(rows) == 0 {
					return "还没有账目。", nil
				}
				totals := map[string]float64{}
				grand := 0.0
				for _, row := range rows {
					totals[row.Category] += row.Amount
					grand += row.Amount
				}
				var b strings.Builder
				fmt.Fprintf(&b, "合计 %.2f：", grand)
				for cat, amount := range totals {
					fmt.Fprintf(&b, " %s %.2f;", cat, amount)
				}
				return b.String(), nil
			},
		},
		&liveTool{
			name: "location_current", store: st,
			description: "按需取一次当前位置；只在用户明确要求且确实需要坐标时调用。宿主会弹系统授权框。",
			parameters:  object(nil),
			run: func(map[string]any) (string, error) {
				req, err := st.LocationRequestNew(now())
				if err != nil {
					return "", err
				}
				return fmt.Sprintf("已发起定位请求 %s；等待宿主回传，不要自行编造坐标。", req.ID), nil
			},
		},
	}
	return out
}
