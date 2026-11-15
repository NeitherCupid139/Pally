//! 契约快照比对（`TESTING.md` §2.2「契约」层的快照部分）。
//!
//! `pally contract` 输出的 TS 骨架是 **Typed Client API v4 的唯一形状真源**，
//! 壳与 `shared/ui` 按它写。契约规则是**只增不改**（`AGENTS.md`、`API_SPEC.md`
//! §1）——所以任何意外变更都必须在评审里显式出现，而不是静默漂移。
//!
//! 更新快照（仅在**有意**改契约时）：
//!
//! ```bash
//! PALLY_UPDATE_CONTRACT=1 cargo test --test contract_snapshot
//! ```
//!
//! 然后 review fixture 的 diff：只允许**增加**行；删改行必须在 PR/commit 里说明
//! 为什么（不兼容变更应升主版本并新增骨架文件）。

use std::path::PathBuf;

fn fixture_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests")
        .join("fixtures")
        .join("contract-v4.ts")
}

#[test]
fn contract_skeleton_matches_fixture() {
    let current = pally::api::server::contract_skeleton();
    let path = fixture_path();

    if std::env::var("PALLY_UPDATE_CONTRACT").as_deref() == Ok("1") {
        std::fs::create_dir_all(path.parent().expect("parent")).expect("fixtures dir");
        std::fs::write(&path, current).expect("write fixture");
        eprintln!("已更新契约快照：{}", path.display());
        return;
    }

    let expected = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "读不到契约快照 {}（{e}）。首次生成：PALLY_UPDATE_CONTRACT=1 cargo test --test contract_snapshot",
            path.display()
        )
    });

    if expected == current {
        return;
    }

    // 给出**第一处**差异的行号与内容：整份骨架几百行，直接打全文读不出重点。
    let mut first: Option<(usize, String, String)> = None;
    let mut e_lines = expected.lines();
    let mut c_lines = current.lines();
    let mut n = 1usize;
    loop {
        match (e_lines.next(), c_lines.next()) {
            (None, None) => break,
            (a, b) => {
                let a = a.unwrap_or("<EOF>");
                let b = b.unwrap_or("<EOF>");
                if a != b {
                    first = Some((n, a.to_string(), b.to_string()));
                    break;
                }
            }
        }
        n += 1;
    }

    let (line, want, got) = first.expect("内容不同却没有差异行（换行差异）");
    panic!(
        "契约骨架与快照不一致（第 {line} 行）。\n  快照: {want}\n  当前: {got}\n\n\
         契约 **只增不改**（API_SPEC §1）。\n\
         - 若是**有意新增**能力：`PALLY_UPDATE_CONTRACT=1 cargo test --test contract_snapshot`，\
         并在提交信息里说明新增了什么。\n\
         - 若是不兼容变更：应升主版本并新增骨架文件。"
    );
}

#[test]
fn registered_public_routes_match_contract_skeleton() {
    use std::collections::BTreeSet;

    const METHODS: &[&str] = &["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
    let source = include_str!("../src/api/server.rs");
    let mut registered = BTreeSet::new();
    let mut offset = 0;
    while let Some(relative) = source[offset..].find(".route(") {
        let start = offset + relative;
        let open = start + ".route".len();
        let bytes = source.as_bytes();
        let mut path_quote = open + 1;
        while bytes[path_quote].is_ascii_whitespace() {
            path_quote += 1;
        }
        assert_eq!(
            bytes[path_quote], b'"',
            "route paths must be static strings"
        );
        let path_start = path_quote + 1;
        let path_end = path_start + source[path_start..].find('"').expect("route path quote");
        let path = &source[path_start..path_end];

        let mut depth = 1usize;
        let mut cursor = open + 1;
        let mut in_string = false;
        let mut escaped = false;
        while cursor < bytes.len() && depth > 0 {
            let byte = bytes[cursor];
            if in_string {
                if escaped {
                    escaped = false;
                } else if byte == b'\\' {
                    escaped = true;
                } else if byte == b'"' {
                    in_string = false;
                }
            } else {
                match byte {
                    b'"' => in_string = true,
                    b'(' => depth += 1,
                    b')' => depth -= 1,
                    _ => {}
                }
            }
            cursor += 1;
        }
        assert_eq!(depth, 0, "unclosed route registration for {path}");
        if path.starts_with("/v1/") {
            let methods = &source[path_end + 1..cursor - 1];
            for method in METHODS {
                let call = format!("{}(", method.to_ascii_lowercase());
                if methods.contains(&call) {
                    // Axum 0.7 uses :param while the public contract keeps {param}.
                    let contract_path = path
                        .split('/')
                        .map(|segment| match segment.strip_prefix(':') {
                            Some(parameter) => format!("{{{parameter}}}"),
                            None => segment.to_string(),
                        })
                        .collect::<Vec<_>>()
                        .join("/");
                    registered.insert(((*method).to_string(), contract_path));
                }
            }
        }
        offset = cursor;
    }

    // Plugin routes are mounted dynamically and have their own plugin contracts.
    let skeleton = pally::api::server::contract_skeleton();
    let start = skeleton.find("// 端点清单").expect("endpoint list start");
    let end = skeleton[start..]
        .find("\nexport type Risk")
        .expect("endpoint list end")
        + start;
    let mut documented = BTreeSet::new();
    let mut method = String::new();
    for line in skeleton[start..end].lines() {
        let Some(comment) = line.trim().strip_prefix("//") else {
            continue;
        };
        for raw in comment.split_whitespace() {
            let token = raw.trim_matches(|c| matches!(c, '|' | ',' | ';'));
            if METHODS.contains(&token) {
                method = token.to_string();
            } else if token.starts_with("/v1/") && !method.is_empty() {
                let path = token
                    .split('?')
                    .next()
                    .unwrap_or(token)
                    .trim_end_matches(|c| matches!(c, '`' | '"' | ')'));
                documented.insert((method.clone(), path.to_string()));
            }
        }
    }

    let missing: Vec<_> = registered.difference(&documented).cloned().collect();
    let extra: Vec<_> = documented.difference(&registered).cloned().collect();
    assert!(
        missing.is_empty() && extra.is_empty(),
        "contract_skeleton route drift; missing={missing:?}, extra={extra:?}"
    );
}
