package store

// Collaboration context previews: a person picks the messages/attachments one
// assistant may read, and the preview records exactly what was granted. The
// assignment that follows is bound to that preview.

import (
	"encoding/json"
	"fmt"
	"time"
)

// AllowedContextActions are the only actions a preview may grant.
var AllowedContextActions = []string{"read_context", "summarize", "draft"}

const (
	previewTTL = 5 * time.Minute
	contextTTL = 24 * time.Hour
)

func allowedAction(action string) bool {
	for _, a := range AllowedContextActions {
		if a == action {
			return true
		}
	}
	return false
}

// CollabPreviewItem is one entry the recipient may read.
type CollabPreviewItem struct {
	Kind        string `json:"kind"`
	ID          string `json:"id"`
	Label       string `json:"label"`
	SafeExcerpt string `json:"safeExcerpt,omitempty"`
	MimeType    string `json:"mimeType,omitempty"`
	Access      string `json:"access"`
}

// CollabPreview is the result of a context preview request.
type CollabPreview struct {
	PreviewID        string              `json:"previewId"`
	RecipientAgentID string              `json:"recipientAgentId"`
	Items            []CollabPreviewItem `json:"items"`
	RequestedActions []string            `json:"requestedActions"`
	EffectiveActions []string            `json:"effectiveActions"`
	DeniedActions    []string            `json:"deniedActions"`
	AccessMode       string              `json:"accessMode"`
	PreviewExpiresAt int64               `json:"previewExpiresAt"`
	AccessTTLMaxSecs int64               `json:"accessTtlMaxSeconds"`
	State            string              `json:"state"`
}

// CollabCreatePreview builds a context preview for one recipient.
func (s *Store) CollabCreatePreview(owner, groupID, recipient string, messageIDs []string, requested []string) (CollabPreview, error) {
	if len(messageIDs) == 0 {
		return CollabPreview{}, fmt.Errorf("上下文范围为空")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	var ownerOK int64
	if err := s.db.QueryRow(
		"SELECT EXISTS(SELECT 1 FROM collab_groups WHERE id = ? AND owner_user_id = ?)",
		groupID, owner).Scan(&ownerOK); err != nil {
		return CollabPreview{}, fmt.Errorf("check group: %w", err)
	}
	if ownerOK == 0 {
		return CollabPreview{}, fmt.Errorf("群组不存在或无权预览")
	}
	var memberOK int64
	if err := s.db.QueryRow(
		"SELECT EXISTS(SELECT 1 FROM collab_group_members WHERE group_id = ? AND actor_type = 'assistant' AND actor_id = ? AND status = 'active')",
		groupID, recipient).Scan(&memberOK); err != nil {
		return CollabPreview{}, fmt.Errorf("check member: %w", err)
	}
	if memberOK == 0 {
		return CollabPreview{}, fmt.Errorf("recipientAgentId 不是有效群组成员")
	}

	effective := []string{}
	denied := []string{}
	seen := map[string]bool{}
	for _, a := range requested {
		if seen[a] {
			continue
		}
		seen[a] = true
		if allowedAction(a) {
			effective = append(effective, a)
		} else {
			denied = append(denied, a)
		}
	}
	if len(effective) == 0 && len(denied) == 0 {
		effective = []string{"read_context"}
	}
	mode := "read_only"
	for _, a := range effective {
		if a != "read_context" {
			mode = "scoped"
			break
		}
	}

	now := time.Now().UnixMilli()
	items := []CollabPreviewItem{}
	for _, id := range messageIDs {
		var body, senderType string
		if err := s.db.QueryRow(
			"SELECT body, sender_type FROM collab_messages WHERE id = ? AND group_id = ?",
			id, groupID).Scan(&body, &senderType); err != nil {
			return CollabPreview{}, fmt.Errorf("选择的消息不属于该群组")
		}
		excerpt := body
		if runes := []rune(excerpt); len(runes) > 240 {
			excerpt = string(runes[:240])
		}
		label := "用户消息"
		if senderType == "assistant" {
			label = "助理消息"
		}
		items = append(items, CollabPreviewItem{
			Kind: "message", ID: id, Label: label, SafeExcerpt: excerpt, Access: "read_only",
		})
	}
	raw, _ := json.Marshal(items)
	preview := CollabPreview{
		PreviewID:        newID(),
		RecipientAgentID: recipient,
		Items:            items,
		RequestedActions: requested,
		EffectiveActions: effective,
		DeniedActions:    denied,
		AccessMode:       mode,
		PreviewExpiresAt: now + previewTTL.Milliseconds(),
		AccessTTLMaxSecs: int64(contextTTL / time.Second),
		State:            "preview_only",
	}
	if _, err := s.db.Exec(
		`INSERT INTO collab_previews (id,group_id,owner_user_id,recipient_agent_id,items_json,effective_actions_json,denied_actions_json,access_mode,state,expires_at,created_at)
		 VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
		preview.PreviewID, groupID, owner, recipient, string(raw),
		marshalStrings(effective), marshalStrings(denied), mode, "preview_only",
		preview.PreviewExpiresAt, now); err != nil {
		return CollabPreview{}, fmt.Errorf("insert preview: %w", err)
	}
	return preview, nil
}

func marshalStrings(v []string) string {
	if v == nil {
		v = []string{}
	}
	raw, _ := json.Marshal(v)
	return string(raw)
}

// CollabDelegate creates a child assignment under an existing one.
func (s *Store) CollabDelegate(groupID, createdBy, assignee, title, parentID, idemKey string) (CollabAssignment, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var parentOK int64
	if err := s.db.QueryRow(
		"SELECT EXISTS(SELECT 1 FROM collab_assignments WHERE id = ? AND group_id = ?)",
		parentID, groupID).Scan(&parentOK); err != nil {
		return CollabAssignment{}, fmt.Errorf("check parent: %w", err)
	}
	if parentOK == 0 {
		return CollabAssignment{}, fmt.Errorf("父任务不存在")
	}
	var memberOK int64
	if err := s.db.QueryRow(
		"SELECT EXISTS(SELECT 1 FROM collab_group_members WHERE group_id = ? AND actor_type = 'assistant' AND actor_id = ? AND status = 'active')",
		groupID, assignee).Scan(&memberOK); err != nil {
		return CollabAssignment{}, fmt.Errorf("check member: %w", err)
	}
	if memberOK == 0 {
		return CollabAssignment{}, fmt.Errorf("接收助理不是有效群组成员")
	}
	now := time.Now().UnixMilli()
	a := CollabAssignment{
		ID: newID(), GroupID: groupID, Title: title, AssignedToID: assignee,
		AssignedTo: assignee, CreatedBy: createdBy, Status: "pending",
		CanCancel: true, ContextAccess: "active", CreatedAt: now,
	}
	if _, err := s.db.Exec(
		`INSERT INTO collab_assignments (id,group_id,created_by,assignee_agent,title,status,idempotency_key,created_at,updated_at)
		 VALUES (?,?,?,?,?,?,?,?,?)`,
		a.ID, groupID, createdBy, assignee, title, "pending", idemKey, now, now); err != nil {
		return CollabAssignment{}, fmt.Errorf("insert assignment: %w", err)
	}
	_, _ = s.db.Exec(
		`INSERT INTO collab_events (group_id,event_type,payload,created_at) VALUES (?,?,?,?)`,
		groupID, "assignment_delegated", "{}", now)
	return a, nil
}
