//! Newline-delimited JSON-RPC for MCP stdio. No HTTP.

use crate::catalog;
use crate::tools::{self, Studio};
use serde_json::{json, Value};

pub fn handle_line(studio: &Studio, line: &str) -> Option<String> {
    let line = line.trim();
    if line.is_empty() {
        return None;
    }
    let msg: Value = serde_json::from_str(line).ok()?;
    let id = msg.get("id").filter(|v| !v.is_null()).cloned()?;
    let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
    let params = msg.get("params").cloned().unwrap_or_else(|| json!({}));
    let body = match method {
        "initialize" => ok(id, initialize(&params)),
        "ping" => ok(id, json!({})),
        "tools/list" => ok(id, json!({"tools": tools::definitions()})),
        "tools/call" => ok(id, tools_call(studio, &params)),
        "resources/list" => match catalog::list_texts(&studio.agent_dir) {
            Ok(files) => ok(id, resources_list(&files)),
            Err(e) => rpc_err(id, -32000, &e),
        },
        "resources/read" => match resources_read(studio, &params) {
            Ok(v) => ok(id, v),
            Err(e) => rpc_err(id, -32000, &e),
        },
        "prompts/list" => ok(id, json!({"prompts": []})),
        _ => rpc_err(id, -32601, "Method not found"),
    };
    Some(body.to_string())
}

fn initialize(params: &Value) -> Value {
    let requested = params
        .get("protocolVersion")
        .and_then(Value::as_str)
        .unwrap_or("2024-11-05");
    let protocol_version = match requested {
        "2024-11-05" | "2025-03-26" | "2025-06-18" => requested,
        _ => "2024-11-05",
    };
    json!({
        "protocolVersion": protocol_version,
        "capabilities": { "tools": {}, "resources": {} },
        "serverInfo": { "name": "video-studio", "version": env!("CARGO_PKG_VERSION") },
        "instructions": "MCP local del engine de Video Studio. No hay servidor de red. Encola presets, lee el timeline y entrega el export a ~/Videos/canales. Briefs y tono de canal están en los resources studio://agent/."
    })
}

fn tools_call(studio: &Studio, params: &Value) -> Value {
    let name = params.get("name").and_then(Value::as_str).unwrap_or("");
    let args = params
        .get("arguments")
        .cloned()
        .unwrap_or_else(|| json!({}));
    match tools::call(studio, name, &args) {
        Ok(v) => content(
            &serde_json::to_string_pretty(&v).unwrap_or_else(|_| v.to_string()),
            false,
        ),
        Err(e) => content(&e, true),
    }
}

fn resources_list(files: &[String]) -> Value {
    json!({
        "resources": files.iter().map(|rel| json!({
            "uri": format!("studio://agent/{rel}"),
            "name": rel,
            "mimeType": "text/plain",
        })).collect::<Vec<_>>()
    })
}

fn resources_read(studio: &Studio, params: &Value) -> Result<Value, String> {
    let uri = params
        .get("uri")
        .and_then(Value::as_str)
        .ok_or_else(|| "missing uri".to_string())?;
    let rel = uri
        .strip_prefix("studio://agent/")
        .ok_or_else(|| format!("unknown uri {uri}"))?;
    let text = catalog::read_text(&studio.agent_dir, rel)?;
    Ok(json!({
        "contents": [{
            "uri": uri,
            "mimeType": "text/plain",
            "text": text,
        }]
    }))
}

fn content(text: &str, is_error: bool) -> Value {
    json!({
        "content": [{"type": "text", "text": text}],
        "isError": is_error,
    })
}

fn ok(id: Value, result: Value) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "result": result})
}

fn rpc_err(id: Value, code: i32, message: &str) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use studio_engine::Engine;

    fn temp_studio(label: &str) -> (Studio, std::path::PathBuf) {
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("studio-mcp-{label}-{stamp}"));
        fs::create_dir_all(root.join("agent").join("briefs")).unwrap();
        fs::write(
            root.join("agent").join("channels.json"),
            r#"{"channels":[]}"#,
        )
        .unwrap();
        fs::write(root.join("agent").join("briefs").join("nota.md"), "nota\n").unwrap();
        let engine = Engine::open(&root).unwrap();
        let studio = Studio {
            engine,
            agent_dir: root.join("agent"),
            worker_leader: false,
        };
        (studio, root)
    }

    fn tool_body(line: &str) -> Value {
        let v: Value = serde_json::from_str(line).unwrap();
        let text = v["result"]["content"][0]["text"].as_str().unwrap();
        serde_json::from_str(text).unwrap()
    }

    #[test]
    fn initialize_lists_tools_and_ignores_notifications() {
        let (studio, root) = temp_studio("init");
        let init = handle_line(
            &studio,
            r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05"}}"#,
        )
        .unwrap();
        assert!(init.contains("video-studio"));
        assert!(init.contains("2024-11-05"));
        assert!(handle_line(
            &studio,
            r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#
        )
        .is_none());
        let listed =
            handle_line(&studio, r#"{"jsonrpc":"2.0","id":2,"method":"tools/list"}"#).unwrap();
        assert!(listed.contains("deliver_to_channel"));
        assert!(listed.contains("enqueue_job"));
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn create_import_and_enqueue_without_running_ffmpeg() {
        let (studio, root) = temp_studio("job");
        let created = handle_line(
            &studio,
            r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"create_project","arguments":{"name":"prueba"}}}"#,
        )
        .unwrap();
        let created = tool_body(&created);
        let project = created["id"].as_str().unwrap();
        let src = root.join("clip.bin");
        fs::write(&src, b"not-a-video").unwrap();
        let import_line = format!(
            r#"{{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{{"name":"import_asset","arguments":{{"project":"{project}","path":"{}"}}}}}}"#,
            src.display()
        );
        let imported = tool_body(&handle_line(&studio, &import_line).unwrap());
        let asset_id = imported["id"].as_str().unwrap();
        let enqueue_line = format!(
            r#"{{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{{"name":"enqueue_job","arguments":{{"project":"{project}","asset_id":"{asset_id}","preset":"silence-only"}}}}}}"#
        );
        let job = tool_body(&handle_line(&studio, &enqueue_line).unwrap());
        assert!(job["id"].as_str().unwrap().len() > 8);
        assert_eq!(job["worker"], "app-or-daemon");
        assert_eq!(job["preset"], "silence-only");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn unknown_tool_is_an_error_result() {
        let (studio, root) = temp_studio("bad");
        let line = handle_line(
            &studio,
            r#"{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"nope","arguments":{}}}"#,
        )
        .unwrap();
        let v: Value = serde_json::from_str(&line).unwrap();
        assert_eq!(v["result"]["isError"], true);
        let _ = fs::remove_dir_all(root);
    }
}
