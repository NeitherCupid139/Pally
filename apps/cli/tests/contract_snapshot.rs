//! 契约快照比对（`TESTING.md` §2.2「契约」层的快照部分）。
//!
//! `pally contract` 输出的 TS 骨架是 **Typed Client API v1 的唯一形状真源**，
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
//! 为什么（v1 不兼容变更应升主版本）。

use std::path::PathBuf;

fn fixture_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests")
        .join("fixtures")
        .join("contract-v1.ts")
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
         契约 v1 **只增不改**（API_SPEC §1）。\n\
         - 若是**有意新增**能力：`PALLY_UPDATE_CONTRACT=1 cargo test --test contract_snapshot`，\
         并在提交信息里说明新增了什么。\n\
         - 若是不兼容变更：v1 不允许；应升主版本（ADR + 新骨架文件）。"
    );
}
