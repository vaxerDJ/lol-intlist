use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::RwLock;

#[derive(Debug, Clone)]
pub struct ClientCredentials {
    pub lcu_port: u16,
    pub lcu_token: String,
    pub riot_port: Option<u16>,
    pub riot_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LobbyParticipant {
    pub puuid: String,
    pub game_name: String,
    pub tag_line: String,
    pub champion_id: i32,
    pub team: String, // "ALLY" | "ENEMY"
    pub assigned_position: String,
    pub is_self: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LcuSnapshot {
    pub connected: bool,
    pub is_mock: bool,
    pub phase: String,
    pub queue_id: Option<i32>,
    pub current_summoner: Option<String>,
    pub current_puuid: Option<String>,
    pub region: String,
    pub lobby_players: Vec<LobbyParticipant>,
    pub recent_players: Vec<LobbyParticipant>,
}

impl Default for LcuSnapshot {
    fn default() -> Self {
        Self {
            connected: false,
            is_mock: false,
            phase: "Disconnected".to_string(),
            queue_id: None,
            current_summoner: None,
            current_puuid: None,
            region: "EUNE".to_string(),
            lobby_players: Vec::new(),
            recent_players: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedRiotAccount {
    pub puuid: String,
    pub game_name: String,
    pub tag_line: String,
}

pub struct SharedLcuState {
    pub snapshot: RwLock<LcuSnapshot>,
    pub credentials: RwLock<Option<ClientCredentials>>,
    pub mock_override: RwLock<Option<LcuSnapshot>>,
    pub http_lcu: Client,
}

impl SharedLcuState {
    pub fn new() -> Self {
        let http_lcu = Client::builder()
            .danger_accept_invalid_certs(true)
            .timeout(Duration::from_millis(5000))
            .build()
            .unwrap_or_else(|_| Client::new());

        Self {
            snapshot: RwLock::new(LcuSnapshot::default()),
            credentials: RwLock::new(None),
            mock_override: RwLock::new(None),
            http_lcu,
        }
    }
}

fn extract_flag(cmdline: &str, key: &str) -> Option<String> {
    let needle = format!("--{}=", key);
    let start = cmdline.find(&needle)? + needle.len();
    let rest = &cmdline[start..];

    let value: String = rest
        .chars()
        .take_while(|&c| c != '"' && c != '\'' && !c.is_whitespace())
        .collect();

    if value.is_empty() {
        None
    } else {
        Some(value)
    }
}

#[cfg(target_os = "windows")]
async fn read_league_commandline() -> Option<String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let output = tokio::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-CimInstance Win32_Process -Filter \"Name='LeagueClientUx.exe'\" | Select-Object -First 1 -ExpandProperty CommandLine)",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .await
        .ok()?;

    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if text.is_empty() {
        None
    } else {
        Some(text)
    }
}

#[cfg(not(target_os = "windows"))]
async fn read_league_commandline() -> Option<String> {
    let output = tokio::process::Command::new("ps")
        .args(["-A", "-o", "args="])
        .output()
        .await
        .ok()?;

    let stdout = String::from_utf8_lossy(&output.stdout);
    stdout
        .lines()
        .find(|line| line.contains("LeagueClientUx") && line.contains("--app-port="))
        .map(|s| s.trim().to_string())
}

fn parse_lockfile_content(content: &str) -> Option<ClientCredentials> {
    let parts: Vec<&str> = content.trim().split(':').collect();
    if parts.len() >= 4 {
        if let Ok(port) = parts[2].parse::<u16>() {
            return Some(ClientCredentials {
                lcu_port: port,
                lcu_token: parts[3].to_string(),
                riot_port: None,
                riot_token: None,
            });
        }
    }
    None
}

#[cfg(target_os = "windows")]
async fn read_league_lockfile_from_process_path() -> Option<ClientCredentials> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let output = tokio::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-Process LeagueClientUx -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Path)",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .await
        .ok()?;

    let exe_path = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if exe_path.is_empty() {
        return None;
    }

    let lock_path = std::path::Path::new(&exe_path).parent()?.join("lockfile");
    let content = std::fs::read_to_string(lock_path).ok()?;
    parse_lockfile_content(&content)
}

#[cfg(not(target_os = "windows"))]
async fn read_league_lockfile_from_process_path() -> Option<ClientCredentials> {
    None
}

fn try_read_lockfile_fallback() -> Option<ClientCredentials> {
    let mut candidates: Vec<std::path::PathBuf> = vec![
        std::path::PathBuf::from(r"C:\Riot Games\League of Legends\lockfile"),
        std::path::PathBuf::from(r"D:\Riot Games\League of Legends\lockfile"),
        std::path::PathBuf::from(r"E:\Riot Games\League of Legends\lockfile"),
        std::path::PathBuf::from(r"F:\Riot Games\League of Legends\lockfile"),
        std::path::PathBuf::from(r"G:\Riot Games\League of Legends\lockfile"),
        std::path::PathBuf::from(r"C:\Program Files\Riot Games\League of Legends\lockfile"),
        std::path::PathBuf::from(r"C:\Program Files (x86)\Riot Games\League of Legends\lockfile"),
        std::path::PathBuf::from("/Applications/League of Legends.app/Contents/LoL/lockfile"),
    ];

    #[cfg(target_os = "windows")]
    {
        let meta_path = r"C:\ProgramData\Riot Games\Metadata\league_of_legends.live\league_of_legends.live.product_settings.yaml";
        if let Ok(yaml_text) = std::fs::read_to_string(meta_path) {
            for line in yaml_text.lines() {
                let trimmed = line.trim();
                if let Some(rest) = trimmed.strip_prefix("product_install_full_path:") {
                    let install_dir = rest.trim().trim_matches('"').trim_matches('\'').trim();
                    if !install_dir.is_empty() {
                        candidates.insert(0, std::path::Path::new(install_dir).join("lockfile"));
                    }
                }
            }
        }
    }

    for path in candidates {
        if let Ok(content) = std::fs::read_to_string(&path) {
            if let Some(creds) = parse_lockfile_content(&content) {
                return Some(creds);
            }
        }
    }
    None
}

pub async fn discover_credentials() -> Option<ClientCredentials> {
    if let Some(cmd) = read_league_commandline().await {
        let lcu_port = extract_flag(&cmd, "app-port")?.parse::<u16>().ok()?;
        let lcu_token = extract_flag(&cmd, "remoting-auth-token")?;
        let riot_port = extract_flag(&cmd, "riotclient-app-port").and_then(|p| p.parse::<u16>().ok());
        let riot_token = extract_flag(&cmd, "riotclient-auth-token");

        return Some(ClientCredentials {
            lcu_port,
            lcu_token,
            riot_port,
            riot_token,
        });
    }

    if let Some(creds) = read_league_lockfile_from_process_path().await {
        return Some(creds);
    }

    try_read_lockfile_fallback()
}

pub async fn lcu_get_json_detailed(
    client: &Client,
    port: u16,
    token: &str,
    path: &str,
) -> Result<Value, String> {
    let url = format!("https://127.0.0.1:{}{}", port, path);
    let resp = client
        .get(&url)
        .basic_auth("riot", Some(token))
        .send()
        .await
        .map_err(|e| format!("Błąd połączenia z LCU dla {}: {}", path, e))?;

    let status = resp.status();
    if !status.is_success() {
        let body = resp.text().await.unwrap_or_default();
        let snippet: String = body.chars().take(180).collect();
        return Err(format!("LCU HTTP {} dla {}: {}", status, path, snippet));
    }

    resp.json::<Value>()
        .await
        .map_err(|e| format!("Nieprawidłowy JSON z LCU dla {}: {}", path, e))
}

pub async fn lcu_get_json(client: &Client, port: u16, token: &str, path: &str) -> Option<Value> {
    lcu_get_json_detailed(client, port, token, path).await.ok()
}

pub async fn lcu_post_empty(
    client: &Client,
    port: u16,
    token: &str,
    path: &str,
) -> Result<(), String> {
    let url = format!("https://127.0.0.1:{}{}", port, path);
    let resp = client
        .post(&url)
        .basic_auth("riot", Some(token))
        .send()
        .await
        .map_err(|e| format!("Błąd połączenia z LCU: {}", e))?;

    if resp.status().is_success() {
        return Ok(());
    }

    let status = resp.status();
    let body = resp.text().await.unwrap_or_default();
    if let Ok(json_val) = serde_json::from_str::<Value>(&body) {
        if let Some(msg) = json_val.get("message").and_then(|v| v.as_str()) {
            return Err(format!("LCU ({}): {}", status, msg));
        }
    }
    Err(format!("LCU zwróciło błąd {} dla {}", status, path))
}

pub async fn lcu_post_json(
    client: &Client,
    port: u16,
    token: &str,
    path: &str,
    body: &Value,
) -> Result<(), String> {
    let url = format!("https://127.0.0.1:{}{}", port, path);
    let resp = client
        .post(&url)
        .basic_auth("riot", Some(token))
        .json(body)
        .send()
        .await
        .map_err(|e| format!("Błąd połączenia z LCU: {}", e))?;

    if resp.status().is_success() {
        return Ok(());
    }

    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();
    if let Ok(json_val) = serde_json::from_str::<Value>(&text) {
        if let Some(msg) = json_val.get("message").and_then(|v| v.as_str()) {
            return Err(format!("LCU ({}): {}", status, msg));
        }
    }
    Err(format!("LCU zwróciło błąd {} dla {}", status, path))
}

pub async fn start_matchmaking_via_lcu(
    state: &SharedLcuState,
    target_queue_id: Option<i32>,
) -> Result<String, String> {
    let creds = {
        let guard = state.credentials.read().await;
        guard.clone()
    }
    .ok_or_else(|| "Klient League of Legends nie jest uruchomiony.".to_string())?;

    if let Some(phase_val) = lcu_get_json(
        &state.http_lcu,
        creds.lcu_port,
        &creds.lcu_token,
        "/lol-gameflow/v1/gameflow-phase",
    )
    .await
    {
        let phase = phase_val.as_str().unwrap_or("");
        match phase {
            "Matchmaking" | "ReadyCheck" => {
                return Ok("Już jesteś w kolejce!".to_string());
            }
            "ChampSelect" | "InProgress" | "GameStart" | "Reconnect" => {
                return Err("Jesteś już w trakcie wyboru bohaterów lub meczu.".to_string());
            }
            _ => {}
        }
    }

    let current_queue_id = lcu_get_json(
        &state.http_lcu,
        creds.lcu_port,
        &creds.lcu_token,
        "/lol-lobby/v2/lobby",
    )
    .await
    .and_then(|val| val.pointer("/gameConfig/queueId").and_then(|v| v.as_i64()))
    .map(|n| n as i32);

    let needs_lobby = match (current_queue_id, target_queue_id) {
        (None, _) => true,
        (Some(cur), Some(target)) if cur != target => true,
        _ => false,
    };

    if needs_lobby {
        let q_id = target_queue_id.unwrap_or(420);
        lcu_post_json(
            &state.http_lcu,
            creds.lcu_port,
            &creds.lcu_token,
            "/lol-lobby/v2/lobby",
            &serde_json::json!({ "queueId": q_id }),
        )
        .await?;
        tokio::time::sleep(Duration::from_millis(350)).await;
    }

    lcu_post_empty(
        &state.http_lcu,
        creds.lcu_port,
        &creds.lcu_token,
        "/lol-lobby/v2/lobby/matchmaking/search",
    )
    .await?;

    let final_queue = target_queue_id.or(current_queue_id).unwrap_or(420);
    Ok(format!("Uruchomiono szukanie meczu (queueId: {}).", final_queue))
}

async fn fetch_summoner_by_puuid(
    client: &Client,
    creds: &ClientCredentials,
    puuid: &str,
) -> Option<(String, String)> {
    if puuid.is_empty() || puuid.chars().all(|c| c == '0' || c == '-') {
        return None;
    }

    let paths = [
        format!("/lol-summoner/v2/summoners/puuid/{}", puuid),
        format!("/lol-summoner/v1/summoners-by-puuid-cached/{}", puuid),
    ];

    for p in paths {
        if let Some(val) = lcu_get_json(client, creds.lcu_port, &creds.lcu_token, &p).await {
            let game_name = val
                .get("gameName")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let tag_line = val
                .get("tagLine")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();

            if !game_name.is_empty() {
                return Some((game_name, tag_line));
            }
        }
    }
    None
}

async fn collect_champ_select_players(
    client: &Client,
    creds: &ClientCredentials,
    self_puuid: &str,
) -> Vec<LobbyParticipant> {
    let mut by_puuid: HashMap<String, LobbyParticipant> = HashMap::new();

    // 1. Riot Client Chat API — odkrywa wszystkich 5 graczy nawet w anonimowym Ranked Solo/Duo!
    if let (Some(r_port), Some(r_token)) = (creds.riot_port, creds.riot_token.as_deref()) {
        if let Some(chat_val) =
            lcu_get_json(client, r_port, r_token, "/chat/v5/participants/champ-select").await
        {
            if let Some(arr) = chat_val.get("participants").and_then(|v| v.as_array()) {
                for item in arr {
                    let puuid = item
                        .get("puuid")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let game_name = item
                        .get("game_name")
                        .or_else(|| item.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let tag_line = item
                        .get("game_tag")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string();

                    if !puuid.is_empty() && !game_name.is_empty() {
                        by_puuid.insert(
                            puuid.clone(),
                            LobbyParticipant {
                                is_self: !self_puuid.is_empty() && puuid == self_puuid,
                                puuid,
                                game_name,
                                tag_line,
                                champion_id: 0,
                                team: "ALLY".to_string(),
                                assigned_position: String::new(),
                            },
                        );
                    }
                }
            }
        }
    }

    // 2. LCU /lol-champ-select/v1/session — wzbogaca o wybranych championów, role i kolejki nieanonimowe
    if let Some(session_val) =
        lcu_get_json(client, creds.lcu_port, &creds.lcu_token, "/lol-champ-select/v1/session").await
    {
        if let Some(my_team) = session_val.get("myTeam").and_then(|v| v.as_array()) {
            for member in my_team {
                let puuid = member
                    .get("puuid")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let champ_id = member
                    .get("championId")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0) as i32;
                let champ_intent = member
                    .get("championPickIntent")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0) as i32;
                let effective_champ = if champ_id > 0 { champ_id } else { champ_intent };
                let pos = member
                    .get("assignedPosition")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_uppercase();

                if !puuid.is_empty() && !puuid.chars().all(|c| c == '0' || c == '-') {
                    if let Some(existing) = by_puuid.get_mut(&puuid) {
                        existing.champion_id = effective_champ;
                        existing.assigned_position = pos;
                    } else if let Some((g_name, t_line)) =
                        fetch_summoner_by_puuid(client, creds, &puuid).await
                    {
                        by_puuid.insert(
                            puuid.clone(),
                            LobbyParticipant {
                                is_self: !self_puuid.is_empty() && puuid == self_puuid,
                                puuid,
                                game_name: g_name,
                                tag_line: t_line,
                                champion_id: effective_champ,
                                team: "ALLY".to_string(),
                                assigned_position: pos,
                            },
                        );
                    }
                }
            }
        }
    }

    let mut result: Vec<LobbyParticipant> = by_puuid.into_values().collect();
    result.sort_by(|a, b| a.is_self.cmp(&b.is_self).then(a.game_name.cmp(&b.game_name)));
    result
}

async fn collect_in_game_players(
    client: &Client,
    creds: &ClientCredentials,
    self_puuid: &str,
) -> Vec<LobbyParticipant> {
    let Some(session_val) =
        lcu_get_json(client, creds.lcu_port, &creds.lcu_token, "/lol-gameflow/v1/session").await
    else {
        return Vec::new();
    };

    let Some(game_data) = session_val.get("gameData") else {
        return Vec::new();
    };

    let team_one = game_data
        .get("teamOne")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let team_two = game_data
        .get("teamTwo")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let self_in_one = team_one.iter().any(|p| {
        p.get("puuid")
            .and_then(|v| v.as_str())
            .map(|id| !self_puuid.is_empty() && id == self_puuid)
            .unwrap_or(false)
    });

    let mut participants = Vec::new();

    for (team_arr, is_team_one) in [(&team_one, true), (&team_two, false)] {
        let team_label = if (self_in_one && is_team_one) || (!self_in_one && !is_team_one) {
            "ALLY"
        } else {
            "ENEMY"
        };

        for p in team_arr {
            let puuid = p
                .get("puuid")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let champ_id = p
                .get("championId")
                .and_then(|v| v.as_i64())
                .unwrap_or(0) as i32;
            let pos = p
                .get("selectedPosition")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_uppercase();

            let mut game_name = p
                .get("gameName")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let mut tag_line = p
                .get("tagLine")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();

            if game_name.is_empty() {
                if let Some(riot_id) = p.get("riotId").and_then(|v| v.as_str()) {
                    if let Some((n, t)) = riot_id.split_once('#') {
                        game_name = n.trim().to_string();
                        tag_line = t.trim().to_string();
                    }
                }
            }

            if game_name.is_empty() && !puuid.is_empty() {
                if let Some((n, t)) = fetch_summoner_by_puuid(client, creds, &puuid).await {
                    game_name = n;
                    tag_line = t;
                }
            }

            if !puuid.is_empty() && !game_name.is_empty() {
                participants.push(LobbyParticipant {
                    is_self: !self_puuid.is_empty() && puuid == self_puuid,
                    puuid,
                    game_name,
                    tag_line,
                    champion_id: champ_id,
                    team: team_label.to_string(),
                    assigned_position: pos,
                });
            }
        }
    }

    participants
}

async fn collect_eog_players(
    client: &Client,
    creds: &ClientCredentials,
    self_puuid: &str,
) -> Vec<LobbyParticipant> {
    let Some(eog_val) = lcu_get_json(
        client,
        creds.lcu_port,
        &creds.lcu_token,
        "/lol-end-of-game/v1/eog-stats-block",
    )
    .await
    else {
        return Vec::new();
    };

    let Some(teams) = eog_val.get("teams").and_then(|v| v.as_array()) else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for team in teams {
        let is_player_team = team
            .get("isPlayerTeam")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let team_label = if is_player_team { "ALLY" } else { "ENEMY" };

        if let Some(players) = team.get("players").and_then(|v| v.as_array()) {
            for p in players {
                let puuid = p
                    .get("puuid")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let game_name = p
                    .get("riotIdGameName")
                    .or_else(|| p.get("gameName"))
                    .or_else(|| p.get("summonerName"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let tag_line = p
                    .get("riotIdTagLine")
                    .or_else(|| p.get("tagLine"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let champ_id = p
                    .get("championId")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0) as i32;

                if !puuid.is_empty() && !game_name.is_empty() {
                    out.push(LobbyParticipant {
                        is_self: !self_puuid.is_empty() && puuid == self_puuid,
                        puuid,
                        game_name,
                        tag_line,
                        champion_id: champ_id,
                        team: team_label.to_string(),
                        assigned_position: String::new(),
                    });
                }
            }
        }
    }

    out
}

fn extract_resolved_account(
    val: &Value,
    fallback_name: &str,
    fallback_tag: &str,
) -> Option<ResolvedRiotAccount> {
    let puuid = val
        .get("puuid")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();

    if puuid.is_empty() || puuid.chars().all(|c| c == '0' || c == '-') {
        return None;
    }

    let resolved_name = val
        .get("gameName")
        .or_else(|| val.pointer("/alias/gameName"))
        .or_else(|| val.pointer("/alias/game_name"))
        .or_else(|| val.get("game_name"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback_name)
        .to_string();

    let resolved_tag = val
        .get("tagLine")
        .or_else(|| val.pointer("/alias/tagLine"))
        .or_else(|| val.pointer("/alias/tag_line"))
        .or_else(|| val.get("gameTag"))
        .or_else(|| val.get("tag_line"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback_tag)
        .to_uppercase();

    Some(ResolvedRiotAccount {
        puuid,
        game_name: resolved_name,
        tag_line: resolved_tag,
    })
}

pub async fn resolve_riot_id_via_lcu(
    state: &SharedLcuState,
    game_name: &str,
    tag_line: &str,
) -> Result<ResolvedRiotAccount, String> {
    let creds = {
        let guard = state.credentials.read().await;
        guard.clone()
    }
    .ok_or_else(|| "Klient League of Legends nie jest aktualnie uruchomiony.".to_string())?;

    let clean_name = game_name.trim();
    let clean_tag = tag_line.trim().trim_start_matches('#');
    let clean_name_lower = clean_name.to_lowercase();
    let clean_tag_lower = clean_tag.to_lowercase();

    // 1. Sprawdź aktualnie zalogowanego summonera
    if let Some(me) = lcu_get_json(
        &state.http_lcu,
        creds.lcu_port,
        &creds.lcu_token,
        "/lol-summoner/v1/current-summoner",
    )
    .await
    {
        if let Some(resolved) = extract_resolved_account(&me, clean_name, clean_tag) {
            if resolved.game_name.to_lowercase() == clean_name_lower
                && resolved.tag_line.to_lowercase() == clean_tag_lower
            {
                return Ok(resolved);
            }
        }
    }

    // 2. Sprawdź listę znajomych w kliencie LoL
    if let Some(friends_val) = lcu_get_json(
        &state.http_lcu,
        creds.lcu_port,
        &creds.lcu_token,
        "/lol-chat/v1/friends",
    )
    .await
    {
        if let Some(arr) = friends_val.as_array() {
            for friend in arr {
                if let Some(resolved) = extract_resolved_account(friend, clean_name, clean_tag) {
                    if resolved.game_name.to_lowercase() == clean_name_lower
                        && resolved.tag_line.to_lowercase() == clean_tag_lower
                    {
                        return Ok(resolved);
                    }
                }
            }
        }
    }

    // 3. LCU alias lookup (oryginalny tag oraz uppercase)
    let mut tag_variants = vec![clean_tag.to_string()];
    let upper_tag = clean_tag.to_uppercase();
    if upper_tag != clean_tag {
        tag_variants.push(upper_tag);
    }
    for tv in tag_variants {
        let path = format!(
            "/lol-summoner/v1/alias/lookup?gameName={}&tagLine={}",
            urlencoding::encode(clean_name),
            urlencoding::encode(&tv)
        );
        if let Some(val) = lcu_get_json(&state.http_lcu, creds.lcu_port, &creds.lcu_token, &path).await {
            if let Some(resolved) = extract_resolved_account(&val, clean_name, &tv) {
                return Ok(resolved);
            }
        }
    }

    // 4. LCU summoners?name=GameName#TagLine
    let full_id = format!("{}#{}", clean_name, clean_tag);
    let sum_path = format!(
        "/lol-summoner/v1/summoners?name={}",
        urlencoding::encode(&full_id)
    );
    if let Some(val) = lcu_get_json(&state.http_lcu, creds.lcu_port, &creds.lcu_token, &sum_path).await {
        if let Some(resolved) = extract_resolved_account(&val, clean_name, clean_tag) {
            return Ok(resolved);
        }
    }

    // 5. Riot Client API fallback (/player-account/aliases/v1/lookup)
    if let (Some(r_port), Some(r_token)) = (creds.riot_port, creds.riot_token.as_deref()) {
        let rc_path = format!(
            "/player-account/aliases/v1/lookup?gameName={}&tagLine={}",
            urlencoding::encode(clean_name),
            urlencoding::encode(clean_tag)
        );
        if let Some(val) = lcu_get_json(&state.http_lcu, r_port, r_token, &rc_path).await {
            if let Some(first) = val.as_array().and_then(|a| a.first()) {
                if let Some(resolved) = extract_resolved_account(first, clean_name, clean_tag) {
                    return Ok(resolved);
                }
            } else if let Some(resolved) = extract_resolved_account(&val, clean_name, clean_tag) {
                return Ok(resolved);
            }
        }
    }

    Err(format!(
        "Nie znaleziono {}#{} na serwerze aktywnego klienta LoL (sprawdź Nick#TAG oraz region EUNE/EUW).",
        clean_name, clean_tag
    ))
}

pub fn build_mock_snapshot() -> LcuSnapshot {
    let lobby = vec![
        LobbyParticipant {
            puuid: "mock-puuid-inter-001".to_string(),
            game_name: "ReformedMid99".to_string(),
            tag_line: "EUNE".to_string(),
            champion_id: 157, // Yasuo
            team: "ALLY".to_string(),
            assigned_position: "MIDDLE".to_string(),
            is_self: false,
        },
        LobbyParticipant {
            puuid: "mock-puuid-disco-002".to_string(),
            game_name: "SnowballTaxi".to_string(),
            tag_line: "EUNE".to_string(),
            champion_id: 20, // Nunu
            team: "ALLY".to_string(),
            assigned_position: "JUNGLE".to_string(),
            is_self: false,
        },
        LobbyParticipant {
            puuid: "mock-puuid-clean-003".to_string(),
            game_name: "KrakowskiSupport".to_string(),
            tag_line: "PL1".to_string(),
            champion_id: 412, // Thresh
            team: "ALLY".to_string(),
            assigned_position: "UTILITY".to_string(),
            is_self: false,
        },
        LobbyParticipant {
            puuid: "mock-puuid-clean-004".to_string(),
            game_name: "TopIslandEnjoyer".to_string(),
            tag_line: "EUNE".to_string(),
            champion_id: 266, // Aatrox
            team: "ALLY".to_string(),
            assigned_position: "TOP".to_string(),
            is_self: false,
        },
    ];

    let recent = vec![
        LobbyParticipant {
            puuid: "mock-puuid-lastgame-01".to_string(),
            game_name: "Draven1v9God".to_string(),
            tag_line: "EUNE".to_string(),
            champion_id: 119, // Draven
            team: "ALLY".to_string(),
            assigned_position: "BOTTOM".to_string(),
            is_self: false,
        },
        LobbyParticipant {
            puuid: "mock-puuid-lastgame-02".to_string(),
            game_name: "AFK Fountain".to_string(),
            tag_line: "EUW".to_string(),
            champion_id: 350, // Yuumi
            team: "ALLY".to_string(),
            assigned_position: "UTILITY".to_string(),
            is_self: false,
        },
        LobbyParticipant {
            puuid: "mock-puuid-enemy-01".to_string(),
            game_name: "TiltedRivenOTP".to_string(),
            tag_line: "EUNE".to_string(),
            champion_id: 92, // Riven
            team: "ENEMY".to_string(),
            assigned_position: "TOP".to_string(),
            is_self: false,
        },
        LobbyParticipant {
            puuid: "mock-puuid-enemy-02".to_string(),
            game_name: "ShacoMindset".to_string(),
            tag_line: "EUNE".to_string(),
            champion_id: 35, // Shaco
            team: "ENEMY".to_string(),
            assigned_position: "JUNGLE".to_string(),
            is_self: false,
        },
    ];

    LcuSnapshot {
        connected: true,
        is_mock: true,
        phase: "ChampSelect".to_string(),
        queue_id: Some(420),
        current_summoner: Some("TwojeKonto#EUNE".to_string()),
        current_puuid: Some("mock-self-puuid".to_string()),
        region: "EUNE".to_string(),
        lobby_players: lobby,
        recent_players: recent,
    }
}

pub fn spawn_lcu_watcher(app: AppHandle, state: Arc<SharedLcuState>) {
    tauri::async_runtime::spawn(async move {
        let mut cached_recent: Vec<LobbyParticipant> = Vec::new();

        loop {
            // Jeśli włączony jest tryb symulacji (Mock), emituj go bez nadpisywania
            if let Some(mock_snap) = state.mock_override.read().await.clone() {
                {
                    let mut snap_guard = state.snapshot.write().await;
                    *snap_guard = mock_snap.clone();
                }
                let _ = app.emit("lcu-update", &mock_snap);
                tokio::time::sleep(Duration::from_millis(2000)).await;
                continue;
            }

            // Sprawdź aktualne poświadczenia lub wyszukaj proces LeagueClientUx
            let mut creds_opt = state.credentials.read().await.clone();
            if creds_opt.is_none() {
                creds_opt = discover_credentials().await;
                if creds_opt.is_some() {
                    *state.credentials.write().await = creds_opt.clone();
                }
            }

            let Some(creds) = creds_opt else {
                let disconnected = LcuSnapshot {
                    connected: false,
                    is_mock: false,
                    phase: "Disconnected".to_string(),
                    queue_id: None,
                    current_summoner: None,
                    current_puuid: None,
                    region: "EUNE".to_string(),
                    lobby_players: Vec::new(),
                    recent_players: cached_recent.clone(),
                };
                *state.snapshot.write().await = disconnected.clone();
                let _ = app.emit("lcu-update", &disconnected);
                tokio::time::sleep(Duration::from_millis(3000)).await;
                continue;
            };

            // Sprawdź fazę gry — jeśli zapytanie zawiedzie, klient LoL został zamknięty
            let Some(phase_val) = lcu_get_json(
                &state.http_lcu,
                creds.lcu_port,
                &creds.lcu_token,
                "/lol-gameflow/v1/gameflow-phase",
            )
            .await
            else {
                *state.credentials.write().await = None;
                tokio::time::sleep(Duration::from_millis(1500)).await;
                continue;
            };

            let phase = phase_val.as_str().unwrap_or("None").to_string();

            let queue_id = if matches!(phase.as_str(), "Lobby" | "Matchmaking" | "ReadyCheck") {
                lcu_get_json(
                    &state.http_lcu,
                    creds.lcu_port,
                    &creds.lcu_token,
                    "/lol-lobby/v2/lobby",
                )
                .await
                .and_then(|val| val.pointer("/gameConfig/queueId").and_then(|v| v.as_i64()))
                .map(|n| n as i32)
            } else {
                None
            };

            // Pobierz dane zalogowanego gracza i regionu
            let mut self_puuid = String::new();
            let mut current_summoner = None;
            if let Some(me) = lcu_get_json(
                &state.http_lcu,
                creds.lcu_port,
                &creds.lcu_token,
                "/lol-summoner/v1/current-summoner",
            )
            .await
            {
                self_puuid = me
                    .get("puuid")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                let gn = me.get("gameName").and_then(|v| v.as_str()).unwrap_or("");
                let tl = me.get("tagLine").and_then(|v| v.as_str()).unwrap_or("");
                if !gn.is_empty() {
                    current_summoner = Some(format!("{}#{}", gn, tl));
                }
            }

            let mut region = "EUNE".to_string();
            if let Some(reg_val) = lcu_get_json(
                &state.http_lcu,
                creds.lcu_port,
                &creds.lcu_token,
                "/riotclient/region-locale",
            )
            .await
            {
                if let Some(r) = reg_val.get("region").and_then(|v| v.as_str()) {
                    if !r.is_empty() {
                        region = r.to_uppercase();
                    }
                }
            }

            let mut lobby_players = Vec::new();

            match phase.as_str() {
                "ChampSelect" => {
                    lobby_players =
                        collect_champ_select_players(&state.http_lcu, &creds, &self_puuid).await;
                    let non_self: Vec<LobbyParticipant> = lobby_players
                        .iter()
                        .filter(|p| !p.is_self)
                        .cloned()
                        .collect();
                    if !non_self.is_empty() {
                        cached_recent = non_self;
                    }
                }
                "GameStart" | "InProgress" | "Reconnect" => {
                    lobby_players =
                        collect_in_game_players(&state.http_lcu, &creds, &self_puuid).await;
                    let non_self: Vec<LobbyParticipant> = lobby_players
                        .iter()
                        .filter(|p| !p.is_self)
                        .cloned()
                        .collect();
                    if !non_self.is_empty() {
                        cached_recent = non_self;
                    }
                }
                "PreEndOfGame" | "EndOfGame" => {
                    let eog = collect_eog_players(&state.http_lcu, &creds, &self_puuid).await;
                    let non_self: Vec<LobbyParticipant> =
                        eog.into_iter().filter(|p| !p.is_self).collect();
                    if !non_self.is_empty() {
                        cached_recent = non_self;
                    }
                }
                _ => {}
            }

            let next_snapshot = LcuSnapshot {
                connected: true,
                is_mock: false,
                phase: phase.clone(),
                queue_id,
                current_summoner,
                current_puuid: if self_puuid.is_empty() {
                    None
                } else {
                    Some(self_puuid)
                },
                region,
                lobby_players,
                recent_players: cached_recent.clone(),
            };

            *state.snapshot.write().await = next_snapshot.clone();
            let _ = app.emit("lcu-update", &next_snapshot);

            let sleep_ms = match phase.as_str() {
                "Lobby" | "Matchmaking" | "ReadyCheck" => 750,
                "ChampSelect" => 1500,
                _ => 2500,
            };
            tokio::time::sleep(Duration::from_millis(sleep_ms)).await;
        }
    });
}
