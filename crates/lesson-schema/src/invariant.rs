//! Invariants shown on the invariant bar ("The invariant bar"). A lesson declares one to four.

use serde::{Deserialize, Serialize};

use crate::ident::{Slug, Text};
use crate::limits::MAX_INVARIANT_LABEL_LEN;

/// One invariant the simulation evaluates after every event.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Invariant {
    /// The invariant id the model reports in `invariant` trace events.
    pub id: Slug,
    /// The bar's label, such as "Customer charged exactly once".
    pub label: Text<MAX_INVARIANT_LABEL_LEN>,
}
