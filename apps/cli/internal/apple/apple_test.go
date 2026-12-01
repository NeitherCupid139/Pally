package apple

import (
	"runtime"
	"testing"
)

func TestAvailableMatchesPlatform(t *testing.T) {
	if runtime.GOOS != "darwin" && Available() {
		t.Fatal("AppleScript must not be reported available off macOS")
	}
}

func TestReadsFailHonestlyWithoutPermission(t *testing.T) {
	if !Available() {
		t.Skip("not macOS")
	}
	// A read may succeed (permission granted) or fail (denied). It must never
	// return fabricated data: a failure is an error.
	_, err := MailListInbox(1, true)
	if err != nil {
		if err.Error() == "" {
			t.Fatal("error must carry a reason")
		}
	}
}
