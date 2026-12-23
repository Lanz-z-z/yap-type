use serde::{Deserialize, Serialize};
use std::net::IpAddr;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkInterfaceInfo {
    pub name: String,
    pub ip: String,
    pub recommended: bool,
}

fn is_virtual_interface(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.starts_with("utun")
        || lower.starts_with("tun")
        || lower.starts_with("tap")
        || lower.starts_with("wg")
        || lower.starts_with("awdl")
        || lower.starts_with("llw")
        || lower.starts_with("anpi")
        || lower.starts_with("bridge")
        || lower.starts_with("veth")
        || lower.starts_with("docker")
        || lower.starts_with("vmnet")
        || lower.starts_with("vbox")
        || lower.starts_with("gif")
        || lower.starts_with("stf")
        || lower.contains("tailscale")
        || lower.contains("zerotier")
        || lower.contains("clash")
        || lower.contains("mihomo")
        || lower.contains("meta")
        || lower.contains("virtual")
        || lower.contains("vethernet")
        || lower.contains("wsl")
        || lower.contains("hyper-v")
        || lower.contains("vmware")
}

fn score_interface(name: &str, ip: std::net::Ipv4Addr) -> Option<(bool, i32)> {
    if ip.is_loopback() || ip.is_link_local() || ip.is_unspecified() {
        return None;
    }

    let octets = ip.octets();
    // 跳过常见代理 / TUN 虚拟网段（如 Clash / Surge Fake-IP 198.18.0.0/15）
    if octets[0] == 198 && (octets[1] == 18 || octets[1] == 19) {
        return None;
    }

    let lower = name.to_ascii_lowercase();
    let is_virtual = is_virtual_interface(&lower);

    let mut score = 0;

    if octets[0] == 192 && octets[1] == 168 {
        score += 100;
    } else if octets[0] == 10 {
        score += 80;
    } else if octets[0] == 172 && (16..=31).contains(&octets[1]) {
        score += 70;
    } else if octets[0] == 100 && (64..=127).contains(&octets[1]) {
        // CGNAT / Tailscale
        score += 20;
    } else {
        score += 30;
    }

    if lower == "en0" || lower.contains("wi-fi") || lower.contains("wifi") || lower.contains("wlan") {
        score += 50;
    } else if lower.starts_with("en") || lower.contains("eth") || name.contains("以太网") {
        score += 25;
    }

    if is_virtual {
        score -= 80;
    }

    Some((is_virtual, score))
}

pub fn discover_lan_interfaces() -> Vec<NetworkInterfaceInfo> {
    let mut physical: Vec<(i32, NetworkInterfaceInfo)> = Vec::new();
    let mut virtual_fallback: Vec<(i32, NetworkInterfaceInfo)> = Vec::new();

    if let Ok(list) = local_ip_address::list_afinet_netifas() {
        for (name, ip) in list {
            if let IpAddr::V4(v4) = ip {
                if let Some((is_virtual, score)) = score_interface(&name, v4) {
                    let ip_str = v4.to_string();
                    let target = if is_virtual {
                        &mut virtual_fallback
                    } else {
                        &mut physical
                    };
                    if !target.iter().any(|(_, item)| item.ip == ip_str) {
                        target.push((
                            score,
                            NetworkInterfaceInfo {
                                name,
                                ip: ip_str,
                                recommended: false,
                            },
                        ));
                    }
                }
            }
        }
    }

    // 只要存在真实物理网卡（Wi-Fi / 以太网），直接隐藏 VPN / 代理等虚拟网卡避免干扰
    let mut scored = if !physical.is_empty() {
        physical
    } else {
        virtual_fallback
    };

    if scored.is_empty() {
        if let Ok(IpAddr::V4(v4)) = local_ip_address::local_ip() {
            scored.push((
                10,
                NetworkInterfaceInfo {
                    name: "local".into(),
                    ip: v4.to_string(),
                    recommended: true,
                },
            ));
        }
    }

    scored.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.name.cmp(&b.1.name)));

    let mut result: Vec<NetworkInterfaceInfo> = scored.into_iter().map(|(_, item)| item).collect();
    if let Some(first) = result.first_mut() {
        first.recommended = true;
    }

    if result.is_empty() {
        result.push(NetworkInterfaceInfo {
            name: "localhost".into(),
            ip: "127.0.0.1".into(),
            recommended: true,
        });
    }

    result
}
