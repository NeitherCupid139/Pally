# imap-proto 0.10.2（本地补丁）

上游：crates.io `imap-proto` 0.10.2（MIT OR Apache-2.0），由 `imap` 2.4 依赖。

改动只有一处：`src/macros.rs` 里三处宏展开末尾的 `;` 去掉。0.10.2 用 nom 5 的
`do_parse!` 风格宏，尾分号会触发 Rust 的
`semicolon_in_expressions_from_macros` future-incompat；上游 0.11 重写后已没有这些宏，
但 `imap` 2.4 的依赖约束是 `^0.10`，只能靠 `[patch.crates-io]` 指到本目录。
接口与行为不变。
