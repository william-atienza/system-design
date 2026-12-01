//! Actor helpers: declaring actors and edges, and tracking an actor's state word.

use crate::error::Error;
use crate::ids::{ActorId, EdgeId, Slug};
use crate::model::Ctx;
use crate::trace::{Actor, Annotations, Edge};

/// Declares an actor: its id and its kind, a role slug the player maps to an icon
/// (`client`, `service`, `store`, `ledger` and so on).
///
/// # Errors
/// [`Error::InvalidSlug`] if either is not a slug.
pub fn actor(id: &str, kind: &str) -> Result<Actor, Error> {
    Ok(Actor {
        id: ActorId::new(id)?,
        kind: Slug::new(kind)?,
    })
}

/// Declares a directed edge from one actor to another. A request and its reply travel on
/// two edges, one each way.
///
/// # Errors
/// [`Error::InvalidSlug`] if an id is not a slug.
pub fn edge(id: &str, from: &str, to: &str) -> Result<Edge, Error> {
    Ok(Edge {
        id: EdgeId::new(id)?,
        from: ActorId::new(from)?,
        to: ActorId::new(to)?,
    })
}

/// An actor's current state word, recording a `state` event at each change.
///
/// Use the words of the design language's state vocabulary
/// (`docs/design-language/kind-to-visual.md`): `waiting` or `processing` while work is in
/// flight, `done` or `captured` once committed, `failed` or `rejected` on failure. A word
/// outside the vocabulary is allowed and simply gets no colour role.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Status {
    actor: ActorId,
    word: Slug,
}

impl Status {
    /// `actor` starts in state `initial`. Nothing is recorded: the first event is the first
    /// change.
    ///
    /// # Errors
    /// [`Error::InvalidSlug`] if `initial` is not a slug.
    pub fn new(actor: ActorId, initial: &str) -> Result<Self, Error> {
        Ok(Self {
            actor,
            word: Slug::new(initial)?,
        })
    }

    /// The actor.
    #[must_use]
    pub const fn actor(&self) -> &ActorId {
        &self.actor
    }

    /// The current state word.
    #[must_use]
    pub fn get(&self) -> &str {
        self.word.as_str()
    }

    /// `true` if the current state is `word`.
    #[must_use]
    pub fn is(&self, word: &str) -> bool {
        self.word.as_str() == word
    }

    /// Moves to `to`, recording `state` from the current word. Returns `false`, and records
    /// nothing, if the actor is already in `to`.
    ///
    /// # Errors
    /// [`Error::InvalidSlug`], or as [`Ctx::state`].
    pub fn set<P: Clone>(
        &mut self,
        ctx: &mut Ctx<P>,
        to: &str,
        annotations: Annotations,
    ) -> Result<bool, Error> {
        if self.is(to) {
            return Ok(false);
        }
        let next = Slug::new(to)?;
        ctx.state(&self.actor, self.word.as_str(), to, annotations)?;
        self.word = next;
        Ok(true)
    }
}
