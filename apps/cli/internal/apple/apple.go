// Package apple reads the macOS system apps (Mail / Reminders / Calendar)
// through AppleScript. The connectors are the only data source: a read that
// fails (no automation permission) returns an error, never fabricated data.
package apple

import (
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
	"time"
)

// MailSummary is one inbox row.
type MailSummary struct {
	ID      string `json:"id"`
	Sender  string `json:"sender"`
	Subject string `json:"subject"`
	Date    string `json:"date"`
	Unread  bool   `json:"unread"`
}

// MailList is the inbox listing.
type MailList struct {
	UnreadCount int           `json:"unread_count"`
	Messages    []MailSummary `json:"messages"`
}

// ReminderItem is one pending reminder.
type ReminderItem struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Due       string `json:"due"`
	Priority  int    `json:"priority"`
	List      string `json:"list"`
	Completed bool   `json:"completed"`
}

// RemindersList is the reminders listing.
type RemindersList struct {
	TotalPending int            `json:"total_pending"`
	Items        []ReminderItem `json:"items"`
}

// CalendarEvent is one event of today.
type CalendarEvent struct {
	ID       string `json:"id"`
	Title    string `json:"title"`
	Start    string `json:"start"`
	End      string `json:"end"`
	Location string `json:"location"`
	Calendar string `json:"calendar"`
}

// CalendarList is today's events.
type CalendarList struct {
	Count  int             `json:"count"`
	Events []CalendarEvent `json:"events"`
}

// Available reports whether AppleScript is present (macOS).
func Available() bool {
	_, err := exec.LookPath("/usr/bin/osascript")
	return err == nil
}

func runScript(script string, timeout time.Duration) (string, error) {
	if !Available() {
		return "", fmt.Errorf("需要 macOS 的 AppleScript")
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	out, err := exec.CommandContext(ctx, "/usr/bin/osascript", "-e", script).CombinedOutput()
	if err != nil {
		msg := strings.TrimSpace(string(out))
		if msg == "" {
			msg = err.Error()
		}
		return "", fmt.Errorf("AppleScript 执行失败：%s", msg)
	}
	return strings.TrimSpace(string(out)), nil
}

// MailList reads the inbox through Mail.app.
func MailListInbox(limit int, unreadOnly bool) (MailList, error) {
	if limit <= 0 || limit > 30 {
		limit = 5
	}
	whose := ""
	if unreadOnly {
		whose = "whose read status is false"
	}
	script := fmt.Sprintf(`
tell application "Mail"
    set totalUnread to count of (messages of inbox whose read status is false)
    set msgs to (messages of inbox %s)
    set outText to "["
    set maxN to %d
    if (count of msgs) < maxN then
        set maxN to (count of msgs)
    end if
    repeat with i from 1 to maxN
        set m to item i of msgs
        set mId to id of m as string
        set mSender to sender of m
        set mSubj to subject of m
        set mDate to date received of m as «class isot» as string
        set mRead to read status of m
        set AppleScript's text item delimiters to "\""
        set sParts to text items of mSender
        set AppleScript's text item delimiters to "\\\""
        set mSender to sParts as string
        set subParts to text items of mSubj
        set mSubj to subParts as string
        set AppleScript's text item delimiters to ""
        if i > 1 then
            set outText to outText & ","
        end if
        set isUnread to "true"
        if mRead is true then
            set isUnread to "false"
        end if
        set outText to outText & "{{\"id\":\"" & mId & "\",\"sender\":\"" & mSender & "\",\"subject\":\"" & mSubj & "\",\"date\":\"" & mDate & "\",\"unread\":" & isUnread & "}}"
    end repeat
    set outText to outText & "]"
    return "{{\"unread_count\":" & totalUnread & ",\"messages\":" & outText & "}}"
end tell
`, whose, limit)
	raw, err := runScript(script, 10*time.Second)
	if err != nil {
		return MailList{}, err
	}
	var list MailList
	if err := json.Unmarshal([]byte(raw), &list); err != nil {
		return MailList{}, fmt.Errorf("解析 Apple Mail 响应失败：%w", err)
	}
	return list, nil
}

// RemindersList reads pending reminders.
func RemindersPending(limit int) (RemindersList, error) {
	if limit <= 0 || limit > 50 {
		limit = 10
	}
	script := fmt.Sprintf(`
tell application "Reminders"
    set outList to {}
    set totalPending to 0
    repeat with aList in lists
        set listName to name of aList
        set rems to (reminders of aList whose completed is false)
        repeat with r in rems
            set totalPending to totalPending + 1
            if (count of outList) < %d then
                set rId to id of r as string
                set rName to name of r
                set rDue to ""
                try
                    if due date of r is not missing value then
                        set rDue to (due date of r as «class isot» as string)
                    end if
                end try
                set rPrio to priority of r as integer
                set AppleScript's text item delimiters to "\""
                set nParts to text items of rName
                set AppleScript's text item delimiters to "\\\""
                set rName to nParts as string
                set lParts to text items of listName
                set listName to lParts as string
                set AppleScript's text item delimiters to ""
                set itemStr to "{{\"id\":\"" & rId & "\",\"title\":\"" & rName & "\",\"due\":\"" & rDue & "\",\"priority\":" & rPrio & ",\"list\":\"" & listName & "\",\"completed\":false}}"
                copy itemStr to end of outList
            end if
        end repeat
    end repeat
    set AppleScript's text item delimiters to ","
    set outText to outList as string
    set AppleScript's text item delimiters to ""
    return "{{\"total_pending\":" & totalPending & ",\"items\":[" & outText & "]}}"
end tell
`, limit)
	raw, err := runScript(script, 5*time.Second)
	if err != nil {
		return RemindersList{}, err
	}
	var list RemindersList
	if err := json.Unmarshal([]byte(raw), &list); err != nil {
		return RemindersList{}, fmt.Errorf("解析提醒事项响应失败：%w", err)
	}
	return list, nil
}

// CalendarToday reads today's events.
func CalendarToday(limit int) (CalendarList, error) {
	if limit <= 0 || limit > 30 {
		limit = 10
	}
	script := fmt.Sprintf(`
tell application "Calendar"
    set todayStart to current date
    set hours of todayStart to 0
    set minutes of todayStart to 0
    set seconds of todayStart to 0
    set todayEnd to todayStart + (24 * 60 * 60)
    set outList to {}
    set totalCount to 0
    repeat with aCal in calendars
        set calName to name of aCal
        set evs to (events of aCal whose start date >= todayStart and start date < todayEnd)
        repeat with e in evs
            set totalCount to totalCount + 1
            if (count of outList) < %d then
                set eId to id of e as string
                set eTitle to summary of e
                set eStart to start date of e as «class isot» as string
                set eEnd to end date of e as «class isot» as string
                set eLoc to ""
                try
                    if location of e is not missing value then
                        set eLoc to location of e as string
                    end if
                end try
                set AppleScript's text item delimiters to "\""
                set tParts to text items of eTitle
                set AppleScript's text item delimiters to "\\\""
                set eTitle to tParts as string
                set lParts to text items of eLoc
                set eLoc to lParts as string
                set cParts to text items of calName
                set calName to cParts as string
                set AppleScript's text item delimiters to ""
                set itemStr to "{{\"id\":\"" & eId & "\",\"title\":\"" & eTitle & "\",\"start\":\"" & eStart & "\",\"end\":\"" & eEnd & "\",\"location\":\"" & eLoc & "\",\"calendar\":\"" & calName & "\"}}"
                copy itemStr to end of outList
            end if
        end repeat
    end repeat
    set AppleScript's text item delimiters to ","
    set outText to outList as string
    set AppleScript's text item delimiters to ""
    return "{{\"count\":" & totalCount & ",\"events\":[" & outText & "]}}"
end tell
`, limit)
	raw, err := runScript(script, 5*time.Second)
	if err != nil {
		return CalendarList{}, err
	}
	var list CalendarList
	if err := json.Unmarshal([]byte(raw), &list); err != nil {
		return CalendarList{}, fmt.Errorf("解析日历响应失败：%w", err)
	}
	return list, nil
}
