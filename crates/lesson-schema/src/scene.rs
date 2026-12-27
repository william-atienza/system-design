//! The scene: actors from the 22-icon set in trust zones, and the edges between them, on the
//! 1200 by 675 grid ("Node, edge and packet grammar"; "Iconography for fintech actors").

use serde::de::Error as _;
use serde::{Deserialize, Deserializer, Serialize};

use crate::ident::{List, Slug, Text, check_slug, checked_str};
use crate::limits::{
    GRID_HEIGHT, GRID_STEP, GRID_WIDTH, MAX_ACTOR_NAME_LEN, MAX_EDGES, MAX_NODES, STORE_COLUMNS,
    STORE_TABLES,
};

/// What the scene shows: at most 9 nodes and 12 edges.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scene {
    /// The nodes, 1 to 9.
    pub actors: List<Actor, 1, MAX_NODES>,
    /// The edges, 0 to 12.
    #[serde(default)]
    pub edges: List<Edge, 0, MAX_EDGES>,
}

/// One node in the scene.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Actor {
    /// Stable id; trace events name it in `actor`.
    pub id: Slug,
    /// The label on the node.
    pub name: Text<MAX_ACTOR_NAME_LEN>,
    /// The icon, from the 22-icon set.
    pub icon: Icon,
    /// The trust zone the node sits in.
    pub zone: Zone,
    /// Horizontal position of the node's centre, in px from the left.
    pub x: GridX,
    /// Vertical position of the node's centre, in px from the top.
    pub y: GridY,
    /// The columns of each table of the store, in the order of the tables (P1-255). Without it the
    /// store is one table that takes `status` and the first amount (K-7).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub columns: Option<List<TableColumns, 1, STORE_TABLES>>,
}

/// The two columns that one table of a store draws after the key.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TableColumns {
    /// The table, as the rows of the trace name it.
    pub table: Slug,
    /// The columns, in order.
    pub fields: List<Column, STORE_COLUMNS, STORE_COLUMNS>,
}

/// One column: a row field, or two with a `+` between them, which one cell shows side by side
/// (`read+version`). The heading is the first field.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(transparent)]
pub struct Column(String);

impl Column {
    /// The column as the file states it.
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// The row fields of the column: one or two.
    pub fn fields(&self) -> impl Iterator<Item = &str> {
        self.0.split('+')
    }
}

fn check_column(s: &str) -> Result<(), String> {
    match s.split_once('+') {
        Some((a, b)) => check_slug(a).and_then(|()| check_slug(b)),
        None => check_slug(s),
    }
}

impl<'de> Deserialize<'de> for Column {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        checked_str(
            d,
            "a row field, or two with a plus sign between them, such as \"read+version\"",
            check_column,
        )
        .map(Self)
    }
}

/// A directed edge between two actors.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Edge {
    /// Stable id; trace events name it in `edge`.
    pub id: Slug,
    /// The sending actor's id.
    pub from: Slug,
    /// The receiving actor's id.
    pub to: Slug,
    /// How the edge is drawn.
    pub style: EdgeStyle,
}

/// Line style of an edge.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum EdgeStyle {
    /// A synchronous call: solid line.
    Sync,
    /// An asynchronous message: dashed line.
    Async,
    /// Replication: double line.
    Replication,
}

/// A horizontal trust zone of the canvas ("Identity and themes").
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Zone {
    /// Customers and their devices.
    Customer,
    /// Gateways at the edge.
    Edge,
    /// The services of the design under study.
    Services,
    /// Stores, queues and caches.
    Data,
    /// External parties: core banking, networks, rails, regulators.
    External,
}

/// The 22 actor icons ("Iconography for fintech actors"): the 21 of the plan, in its order, and the
/// browser, which lesson B3 added.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Icon {
    /// Customer.
    Customer,
    /// Mobile app.
    MobileApp,
    /// Browser.
    Browser,
    /// Third-party provider.
    ThirdPartyProvider,
    /// API gateway.
    ApiGateway,
    /// Payments service.
    PaymentsService,
    /// Ledger.
    Ledger,
    /// Fraud engine.
    FraudEngine,
    /// Message broker.
    MessageBroker,
    /// Database.
    Database,
    /// Core banking system.
    CoreBanking,
    /// Card network.
    CardNetwork,
    /// Regulator or audit.
    Regulator,
    /// Clock or scheduler.
    Scheduler,
    /// Rail switch.
    RailSwitch,
    /// Settlement bank.
    SettlementBank,
    /// Merchant device.
    MerchantDevice,
    /// Acquirer.
    Acquirer,
    /// Issuer.
    Issuer,
    /// Cache.
    Cache,
    /// Worker.
    Worker,
    /// Hardware security module.
    Hsm,
}

impl Icon {
    /// Every icon, in declaration order; the JSON Schema enum lists the same identifiers.
    pub const ALL: [Self; 22] = [
        Self::Customer,
        Self::MobileApp,
        Self::Browser,
        Self::ThirdPartyProvider,
        Self::ApiGateway,
        Self::PaymentsService,
        Self::Ledger,
        Self::FraudEngine,
        Self::MessageBroker,
        Self::Database,
        Self::CoreBanking,
        Self::CardNetwork,
        Self::Regulator,
        Self::Scheduler,
        Self::RailSwitch,
        Self::SettlementBank,
        Self::MerchantDevice,
        Self::Acquirer,
        Self::Issuer,
        Self::Cache,
        Self::Worker,
        Self::Hsm,
    ];
}

/// A position on one axis: 0 to `MAX` px, on the 8 px grid.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
#[serde(transparent)]
pub struct Coord<const MAX: u16>(u16);

/// A horizontal position, 0 to 1200 px.
pub type GridX = Coord<GRID_WIDTH>;
/// A vertical position, 0 to 675 px (672 on the 8 px grid).
pub type GridY = Coord<GRID_HEIGHT>;

impl<const MAX: u16> Coord<MAX> {
    /// The position in px.
    #[must_use]
    pub fn get(self) -> u16 {
        self.0
    }
}

impl<'de, const MAX: u16> Deserialize<'de> for Coord<MAX> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        let v = u16::deserialize(d)?;
        if v > MAX || v.checked_rem(GRID_STEP) != Some(0) {
            return Err(D::Error::custom(format!(
                "position {v} is off the grid: use a multiple of {GRID_STEP} from 0 to {MAX}"
            )));
        }
        Ok(Self(v))
    }
}
