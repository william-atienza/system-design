//! Same seed, same trace: a toy payment flow with random latency, lost replies, timeouts
//! and retries, run many times over many seeds.
#![forbid(unsafe_code)]
#![allow(
    clippy::unwrap_used,
    clippy::arithmetic_side_effects,
    clippy::indexing_slicing,
    clippy::too_many_lines,
    reason = "test code: a failure should stop the test"
)]

use std::collections::BTreeMap;
use std::format;
use std::string::String;

use sim_core::trace::{
    Annotations, CurrencyCode, DropReason, InvariantPayload, Kind, Payload, PostEntryPayload,
    SendPayload, Side, TimeoutPayload, WireMoney,
};
use sim_core::{
    ActorId, Config, Duration, EdgeId, Engine, MsgId, Next, Outgoing, Slug, Text, Trace,
};

#[derive(Clone, Debug, PartialEq, Eq)]
enum Data {
    Pay {
        transfer: u32,
        attempt: u16,
    },
    Ack {
        transfer: u32,
    },
    Timeout {
        transfer: u32,
        attempt: u16,
        msg: MsgId,
    },
}

fn slug(s: &str) -> Slug {
    Slug::new(s).unwrap()
}
fn actor(s: &str) -> ActorId {
    ActorId::new(s).unwrap()
}
fn edge(s: &str) -> EdgeId {
    EdgeId::new(s).unwrap()
}
fn ms(n: u64) -> Duration {
    Duration::from_millis(n).unwrap()
}

/// Runs the toy flow: `transfers` payments, each retried up to three times.
fn run(seed: u64, transfers: u32) -> Trace {
    let eur = CurrencyCode::new("EUR").unwrap();
    let mut e: Engine<Data> =
        Engine::new(Config::new(slug("toy-retry"), slug("lossy-replies"), seed)).unwrap();
    for (id, kind) in [
        ("client", "client"),
        ("api", "service"),
        ("ledger", "ledger"),
    ] {
        e.declare_actor(actor(id), slug(kind)).unwrap();
    }
    e.declare_edge(edge("client-to-api"), actor("client"), actor("api"))
        .unwrap();
    e.declare_edge(edge("api-to-client"), actor("api"), actor("client"))
        .unwrap();

    let mut next_msg = 0u32;
    let mut fresh = || -> MsgId {
        next_msg += 1;
        MsgId::new(&format!("m{next_msg}")).unwrap()
    };
    let mut acked: BTreeMap<u32, bool> = BTreeMap::new();
    let mut posted_minor: i128 = 0;
    let mut expected_minor: i128 = 0;

    let send_pay = |e: &mut Engine<Data>, msg: MsgId, transfer: u32, attempt: u16| {
        let latency = ms(e.rng().between(5, 40).unwrap());
        let mut payload = SendPayload::new(msg.clone(), slug("pay"));
        payload.reference = Some(Text::new(&format!("tr-{transfer}")).unwrap());
        payload.amount = Some(WireMoney::new(1_000 * i128::from(transfer + 1), eur));
        payload.attempt = Some(attempt);
        e.send(Outgoing {
            actor: actor("client"),
            edge: edge("client-to-api"),
            payload,
            latency,
            on_send: Annotations::NONE,
            on_receive: Annotations::NONE,
            data: Data::Pay { transfer, attempt },
        })
        .unwrap();
        e.set_timer(
            actor("client"),
            ms(100),
            Data::Timeout {
                transfer,
                attempt,
                msg,
            },
        )
        .unwrap();
    };

    for transfer in 0..transfers {
        acked.insert(transfer, false);
        expected_minor += 1_000 * i128::from(transfer + 1);
        let msg = fresh();
        send_pay(&mut e, msg, transfer, 1);
    }

    while let Some(next) = e.step().unwrap() {
        match next {
            Next::Delivered(d) => match d.data {
                Data::Pay { transfer, attempt } => {
                    // No idempotency key: every attempt that arrives posts again.
                    let amount = WireMoney::new(1_000 * i128::from(transfer + 1), eur);
                    let group = slug(&format!("post-{}", d.msg));
                    for (side, account) in [(Side::Dr, "customer"), (Side::Cr, "merchant")] {
                        e.record(
                            Some(actor("ledger")),
                            Annotations::concurrent(group.clone()),
                            Payload::PostEntry(PostEntryPayload {
                                entry: slug(&format!("e-{}", d.msg)),
                                transfer: Text::new(&format!("tr-{transfer}")).unwrap(),
                                account: slug(account),
                                side,
                                amount,
                            }),
                        )
                        .unwrap();
                    }
                    posted_minor += amount.minor;
                    let reply = fresh();
                    let latency = ms(e.rng().between(5, 120).unwrap());
                    let mut payload = SendPayload::new(reply.clone(), slug("ack"));
                    payload.attempt = Some(attempt);
                    e.send(Outgoing {
                        actor: actor("api"),
                        edge: edge("api-to-client"),
                        payload,
                        latency,
                        on_send: Annotations::NONE,
                        on_receive: Annotations::NONE,
                        data: Data::Ack { transfer },
                    })
                    .unwrap();
                    if e.rng().chance(1, 4).unwrap() {
                        e.drop_in_flight(&reply, DropReason::Fault, Annotations::NONE)
                            .unwrap();
                    }
                }
                Data::Ack { transfer } => {
                    acked.insert(transfer, true);
                }
                Data::Timeout { .. } => unreachable!("timeouts are timers"),
            },
            Next::Woke(w) => {
                if let Data::Timeout {
                    transfer,
                    attempt,
                    msg,
                } = w.data
                    && !acked[&transfer]
                {
                    e.record(
                        Some(actor("client")),
                        Annotations::NONE,
                        Payload::Timeout(TimeoutPayload {
                            msg,
                            after: ms(100),
                        }),
                    )
                    .unwrap();
                    if attempt < 3 {
                        let retry = fresh();
                        send_pay(&mut e, retry, transfer, attempt + 1);
                    }
                }
            }
            Next::Forged(_) => unreachable!("this run injects no messages"),
        }
    }
    e.record(
        None,
        Annotations::marker(slug("ledger-check")),
        Payload::Invariant(
            InvariantPayload::check(
                slug("posted-equals-requested"),
                WireMoney::new(posted_minor, eur),
                WireMoney::new(expected_minor, eur),
            )
            .unwrap(),
        ),
    )
    .unwrap();
    e.finish().unwrap()
}

/// FNV-1a over the trace's debug form: a tripwire for any change to the stream or the
/// engine's ordering. P0-16 replaces it with the golden JSON bytes.
fn digest(trace: &Trace) -> u64 {
    let text: String = format!("{trace:?}");
    text.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    })
}

#[test]
fn same_seed_same_trace_over_many_seeds() {
    for seed in 0..300 {
        let a = run(seed, 5);
        let b = run(seed, 5);
        assert_eq!(a, b, "seed {seed}");
        assert_eq!(digest(&a), digest(&b));
    }
}

#[test]
fn different_seeds_give_different_traces() {
    let distinct: std::collections::BTreeSet<u64> = (0..50).map(|s| digest(&run(s, 5))).collect();
    assert!(
        distinct.len() > 45,
        "only {} distinct traces",
        distinct.len()
    );
}

#[test]
fn traces_follow_the_contract_rules() {
    for seed in 0..100 {
        let t = run(seed, 5);
        let events = t.events();
        for (n, ev) in events.iter().enumerate() {
            assert_eq!(ev.seq as usize, n);
        }
        assert!(events.windows(2).all(|w| w[0].t <= w[1].t));
        assert_eq!(events.last().unwrap().payload.kind(), Kind::Invariant);
    }
}

#[test]
fn some_runs_lose_money_integrity() {
    // Without an idempotency key, a retry after a lost reply posts twice. The invariant
    // must catch it for at least one seed, or the toy flow is not exercising faults.
    let violated = (0..100).any(|s| {
        matches!(
            run(s, 5).events().last().unwrap().payload,
            Payload::Invariant(ref p) if p.discrepancy.minor != 0
        )
    });
    assert!(violated);
}

#[test]
fn golden_digests() {
    // Pinned: a change here changes every golden trace (contract change, ADR-002).
    let got: Vec<(u64, u64)> = [0, 42, u64::MAX]
        .into_iter()
        .map(|s| (s, digest(&run(s, 5))))
        .collect();
    let expected = vec![
        (0, 0xc43e_5c61_f6e3_67c3),
        (42, 0x8809_bcf8_668e_a912),
        (u64::MAX, 0xd228_1691_9951_5527),
    ];
    assert_eq!(got, expected, "digests: {got:x?}");
}
