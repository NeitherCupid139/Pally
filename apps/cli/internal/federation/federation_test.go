package federation

import (
	"encoding/base64"
	"testing"
)

func fixture(t *testing.T) (Identity, Identity) {
	t.Helper()
	alice, err := Generate("dev_alice", 1000)
	if err != nil {
		t.Fatal(err)
	}
	bob, err := Generate("dev_bob", 1000)
	if err != nil {
		t.Fatal(err)
	}
	return alice, bob
}

func TestEnvelopeSignVerifyAndSeal(t *testing.T) {
	alice, bob := fixture(t)
	alicePub, _ := alice.PublicKey()
	bobEnc, _ := bob.EncPublicKey()

	env, err := NewEnvelope(alice, "dev_bob", bobEnc, map[string]any{
		"title": "周会", "start": "2026-12-01 10:00",
	}, 1000, 60)
	if err != nil {
		t.Fatalf("new envelope: %v", err)
	}
	if env.Enc == nil {
		t.Fatal("must be encrypted when the recipient has a key")
	}
	if len(env.Fields) != 0 {
		t.Fatal("encrypted envelope must not carry plaintext")
	}
	// The envelope is signed by alice; verification uses her public key.
	if err := env.Verify("dev_bob", alicePub, 2000); err != nil {
		t.Fatalf("verify: %v", err)
	}
	// Tampering with the ciphertext fails the signature.
	env.Enc.CT = base64.StdEncoding.EncodeToString([]byte("tampered"))
	if err := env.Verify("dev_bob", alicePub, 2000); err == nil {
		t.Fatal("tampered ciphertext must fail")
	}
}

func TestSealOpenRoundtrip(t *testing.T) {
	alice, bob := fixture(t)
	aliceEnc, _ := alice.EncPublicKey()
	bobEnc, _ := bob.EncPublicKey()
	aad := []byte("header")
	plaintext := []byte(`{"title":"周会"}`)
	sealed, err := Seal(bobEnc, aad, plaintext)
	if err != nil {
		t.Fatalf("seal: %v", err)
	}
	got, err := Open(bob, aliceEnc, aad, sealed)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if string(got) != string(plaintext) {
		t.Fatalf("got = %s", got)
	}
	// A different AAD fails.
	if _, err := Open(bob, aliceEnc, []byte("other"), sealed); err == nil {
		t.Fatal("wrong AAD must fail")
	}
}

func TestValidateFieldsRejectsBadShapes(t *testing.T) {
	if err := ValidateFields(map[string]any{"title": "ok"}); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []map[string]any{
		{"nope": "x"},
		{"title": nil},
		{"title": map[string]any{"nested": true}},
	} {
		if err := ValidateFields(bad); err == nil {
			t.Fatalf("bad fields accepted: %+v", bad)
		}
	}
}

func TestAttestation(t *testing.T) {
	alice, _ := fixture(t)
	alicePub, _ := alice.PublicKey()
	att, err := NewAttestation(alice, "m1", "dev_bob")
	if err != nil {
		t.Fatal(err)
	}
	if err := att.Verify("m1", "dev_bob", alicePub); err != nil {
		t.Fatalf("verify: %v", err)
	}
	if err := att.Verify("m2", "dev_bob", alicePub); err == nil {
		t.Fatal("mismatched message id must fail")
	}
}
