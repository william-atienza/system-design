//! The `concurrent-pair` fault: two requests whose atomic steps interleave under one
//! schedule.
//!
//! A model that supports the fault declares the pair ([`crate::Model::concurrent_pair`]):
//! two requests, each with a business reference and a number of atomic steps. When the
//! fault's `at` time comes, the engine records the launch, two `state` events on the target
//! actor, one per request (`ref` is the request's reference, `queued` to `processing`,
//! `cause: "fault"`), sharing the `concurrent` group named by the fault's id, so the timeline
//! draws them in one bracket. It then hands the model every step in schedule order, all at
//! that same simulated time, as [`crate::Next::Step`]. A step is one call to the model's
//! handler; the engine never splits it, and nothing else runs between two steps of the
//! schedule. The model's own events in a step carry no group, so the player plays them in
//! `seq` order and the learner sees the interleaving.
//!
//! The schedule is the fault's `schedule` parameter when the plan names one (text such as
//! `abba`; it must fit the declared pair), or else the one the run's seed picks
//! ([`super::Schedule::from_seed`]). [`crate::FaultReport::schedule`] says which ran.
//!
//! If the target actor is crashed when a step comes due, the step is lost, as a crashed
//! actor's timers are.

use crate::ids::{ActorId, Slug, Text};

use super::schedule::{Lane, PairShape, Schedule};

/// One atomic step of a concurrent pair, handed to the model by [`crate::Engine::step`].
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct Step {
    /// The fault's id; also the `concurrent` group of the launch.
    pub pair: Slug,
    /// The actor both requests run on (the fault's target).
    pub actor: ActorId,
    /// Which request steps.
    pub lane: Lane,
    /// Its reference, as the model declared it.
    pub reference: Text,
    /// Which of the request's steps this is, from 0.
    pub index: u8,
}

/// The armed pair during a run.
#[derive(Clone, Debug)]
pub(crate) struct Pair {
    /// Position of the fault in the plan.
    pub fault: usize,
    pub id: Slug,
    pub actor: ActorId,
    pub shape: PairShape,
    pub schedule: Schedule,
}

impl Pair {
    /// The steps in schedule order.
    pub fn steps(&self) -> impl Iterator<Item = Step> + '_ {
        let (mut done_a, mut done_b) = (0u8, 0u8);
        self.schedule.lanes().iter().map(move |&lane| {
            let slot = match lane {
                Lane::A => &mut done_a,
                Lane::B => &mut done_b,
            };
            let index = *slot;
            *slot = slot.saturating_add(1);
            Step {
                pair: self.id.clone(),
                actor: self.actor.clone(),
                lane,
                reference: self.shape.lane(lane).reference.clone(),
                index,
            }
        })
    }
}
