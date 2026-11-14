use pally::device::{record_with_credentials, verify_secret};

#[test]
fn cloud_credentials_are_hashed_before_storage() {
    let secret = "ab".repeat(32);
    let record = record_with_credentials(
        "dev_0123456789abcdef0123456789abcdef",
        "iPhone",
        &secret,
        42,
    )
    .expect("valid cloud credential");

    assert_ne!(record.secret_hash, secret);
    assert!(verify_secret(&record, &secret));
    assert!(!verify_secret(&record, &"cd".repeat(32)));
}

#[test]
fn cloud_credentials_reject_invalid_shapes() {
    let secret = "ab".repeat(32);
    let id = "dev_0123456789abcdef0123456789abcdef";

    assert!(record_with_credentials("dev_bad", "iPhone", &secret, 42).is_err());
    assert!(record_with_credentials(id, " ", &secret, 42).is_err());
    assert!(record_with_credentials(id, "iPhone", "not-hex", 42).is_err());
}
