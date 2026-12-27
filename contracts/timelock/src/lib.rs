#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, Address, BytesN, Env, Symbol, Vec,
};

const DAY_IN_LEDGERS: u32 = 17_280;
const TTL_EXTEND_TO: u32 = DAY_IN_LEDGERS * 30;
const TTL_THRESHOLD: u32 = DAY_IN_LEDGERS * 15;
const MAX_MIN_DELAY_SECONDS: u64 = 60 * 60 * 24 * 30;

#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub struct Config {
    pub owners: Vec<Address>,
    pub threshold: u32,
    pub min_delay: u64,
}

#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub enum ProposalStatus {
    Pending,
    Executed,
    Cancelled,
}

#[derive(Clone, Debug, Eq, PartialEq)]
#[contracttype]
pub struct Proposal {
    pub id: u64,
    pub proposer: Address,
    pub target: Address,
    pub function_name: Symbol,
    pub eta: u64,
    pub wasm_hash: Option<BytesN<32>>,
    pub approvals: Vec<Address>,
    pub status: ProposalStatus,
}

#[derive(Clone)]
#[contracttype]
enum DataKey {
    Config,
    NextId,
    Proposal(u64),
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    InvalidThreshold = 3,
    InvalidDelay = 4,
    NotOwner = 5,
    ProposalNotFound = 6,
    AlreadyApproved = 7,
    InvalidStatus = 8,
    QuorumNotMet = 9,
    DelayNotElapsed = 10,
}

#[contract]
pub struct TimelockContract;

#[contractimpl]
impl TimelockContract {
    /// Initializes the timelock with multisig owners, approval threshold, and minimum delay.
    pub fn init(
        env: Env,
        owners: Vec<Address>,
        threshold: u32,
        min_delay: u64,
    ) -> Result<(), Error> {
        if env.storage().instance().has(&DataKey::Config) {
            return Err(Error::AlreadyInitialized);
        }
        let owner_count = owners.len();
        if owner_count == 0 || threshold == 0 || threshold > owner_count {
            return Err(Error::InvalidThreshold);
        }
        if min_delay > MAX_MIN_DELAY_SECONDS {
            return Err(Error::InvalidDelay);
        }

        let cfg = Config {
            owners,
            threshold,
            min_delay,
        };
        env.storage().instance().set(&DataKey::Config, &cfg);
        env.storage().instance().set(&DataKey::NextId, &0u64);
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);
        Ok(())
    }

    /// Creates a new time-locked governance proposal and records the proposer's initial approval.
    pub fn propose(
        env: Env,
        proposer: Address,
        target: Address,
        function_name: Symbol,
        eta: u64,
        wasm_hash: Option<BytesN<32>>,
    ) -> Result<u64, Error> {
        proposer.require_auth();
        let cfg = Self::load_config(&env)?;
        if !Self::is_owner(&cfg, &proposer) {
            return Err(Error::NotOwner);
        }

        let now = env.ledger().timestamp();
        if eta < now.saturating_add(cfg.min_delay) {
            return Err(Error::InvalidDelay);
        }

        let id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextId)
            .unwrap_or(0u64);
        let mut approvals = Vec::new(&env);
        approvals.push_back(proposer.clone());

        let proposal = Proposal {
            id,
            proposer,
            target,
            function_name,
            eta,
            wasm_hash,
            approvals,
            status: ProposalStatus::Pending,
        };

        env.storage()
            .persistent()
            .set(&DataKey::Proposal(id), &proposal);
        env.storage()
            .persistent()
            .extend_ttl(&DataKey::Proposal(id), TTL_THRESHOLD, TTL_EXTEND_TO);
        env.storage()
            .instance()
            .set(&DataKey::NextId, &id.saturating_add(1));
        Ok(id)
    }

    /// Records an owner's approval for a pending proposal and returns the new approval count.
    pub fn approve(env: Env, owner: Address, proposal_id: u64) -> Result<u32, Error> {
        owner.require_auth();
        let cfg = Self::load_config(&env)?;
        if !Self::is_owner(&cfg, &owner) {
            return Err(Error::NotOwner);
        }

        let mut proposal = Self::load_proposal(&env, proposal_id)?;
        if proposal.status != ProposalStatus::Pending {
            return Err(Error::InvalidStatus);
        }
        if proposal.approvals.contains(&owner) {
            return Err(Error::AlreadyApproved);
        }

        proposal.approvals.push_back(owner);
        let count = proposal.approvals.len();
        Self::save_proposal(&env, &proposal);
        Ok(count)
    }

    /// Cancels a pending proposal (owner-authorized).
    pub fn cancel(env: Env, owner: Address, proposal_id: u64) -> Result<(), Error> {
        owner.require_auth();
        let cfg = Self::load_config(&env)?;
        if !Self::is_owner(&cfg, &owner) {
            return Err(Error::NotOwner);
        }

        let mut proposal = Self::load_proposal(&env, proposal_id)?;
        if proposal.status != ProposalStatus::Pending {
            return Err(Error::InvalidStatus);
        }
        proposal.status = ProposalStatus::Cancelled;
        Self::save_proposal(&env, &proposal);
        Ok(())
    }

    /// Marks a queued proposal executed once quorum is met and its timelock delay has elapsed.
    pub fn execute(env: Env, executor: Address, proposal_id: u64) -> Result<Proposal, Error> {
        executor.require_auth();
        let cfg = Self::load_config(&env)?;
        let mut proposal = Self::load_proposal(&env, proposal_id)?;

        if proposal.status != ProposalStatus::Pending {
            return Err(Error::InvalidStatus);
        }
        if proposal.approvals.len() < cfg.threshold {
            return Err(Error::QuorumNotMet);
        }
        if env.ledger().timestamp() < proposal.eta {
            return Err(Error::DelayNotElapsed);
        }

        proposal.status = ProposalStatus::Executed;
        Self::save_proposal(&env, &proposal);
        Ok(proposal)
    }

    /// Returns a proposal by ID.
    pub fn get_proposal(env: Env, proposal_id: u64) -> Result<Proposal, Error> {
        Self::load_proposal(&env, proposal_id)
    }

    /// Returns the timelock multisig configuration.
    pub fn get_config(env: Env) -> Result<Config, Error> {
        Self::load_config(&env)
    }

    fn load_config(env: &Env) -> Result<Config, Error> {
        env.storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(Error::NotInitialized)
    }

    fn load_proposal(env: &Env, proposal_id: u64) -> Result<Proposal, Error> {
        env.storage()
            .persistent()
            .get(&DataKey::Proposal(proposal_id))
            .ok_or(Error::ProposalNotFound)
    }

    fn save_proposal(env: &Env, proposal: &Proposal) {
        env.storage()
            .persistent()
            .set(&DataKey::Proposal(proposal.id), proposal);
        env.storage().persistent().extend_ttl(
            &DataKey::Proposal(proposal.id),
            TTL_THRESHOLD,
            TTL_EXTEND_TO,
        );
    }

    fn is_owner(cfg: &Config, candidate: &Address) -> bool {
        cfg.owners.contains(candidate)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{
        testutils::{Address as _, Ledger},
        vec, Symbol,
    };

    #[test]
    fn propose_approve_wait_execute_lifecycle() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(TimelockContract, ());
        let client = TimelockContractClient::new(&env, &contract_id);

        let o1 = Address::generate(&env);
        let o2 = Address::generate(&env);
        let target = Address::generate(&env);
        let owners = vec![&env, o1.clone(), o2.clone()];

        client.init(&owners, &2, &3600);
        let id = client.propose(&o1, &target, &Symbol::new(&env, "upgrade"), &3600, &None);
        assert_eq!(id, 0);

        // Quorum not met with 1 approval.
        assert_eq!(client.try_execute(&o1, &id), Err(Ok(Error::QuorumNotMet)));

        // Duplicate approval rejected.
        assert_eq!(
            client.try_approve(&o1, &id),
            Err(Ok(Error::AlreadyApproved))
        );

        // Second approval satisfies threshold.
        assert_eq!(client.approve(&o2, &id), 2);

        // Delay not yet elapsed.
        assert_eq!(
            client.try_execute(&o1, &id),
            Err(Ok(Error::DelayNotElapsed))
        );

        env.ledger().with_mut(|li| {
            li.timestamp = 3600;
        });
        let executed = client.execute(&o1, &id);
        assert_eq!(executed.status, ProposalStatus::Executed);
    }

    #[test]
    fn cancel_requires_owner_and_blocks_execution() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(TimelockContract, ());
        let client = TimelockContractClient::new(&env, &contract_id);

        let o1 = Address::generate(&env);
        let o2 = Address::generate(&env);
        let outsider = Address::generate(&env);
        let target = Address::generate(&env);
        let owners = vec![&env, o1.clone(), o2.clone()];

        client.init(&owners, &1, &3600);
        let id = client.propose(&o1, &target, &Symbol::new(&env, "upgrade"), &3600, &None);

        // Non-owners cannot cancel, and the proposal stays pending.
        assert_eq!(client.try_cancel(&outsider, &id), Err(Ok(Error::NotOwner)));
        assert_eq!(client.get_proposal(&id).status, ProposalStatus::Pending);

        // Any owner can cancel, and must authorize the call.
        client.cancel(&o2, &id);
        let auths = env.auths();
        assert_eq!(auths.len(), 1);
        assert_eq!(auths[0].0, o2);
        assert_eq!(client.get_proposal(&id).status, ProposalStatus::Cancelled);

        // Quorum is met and the delay has elapsed, so only the status blocks execution.
        env.ledger().with_mut(|li| {
            li.timestamp = 3600;
        });
        assert_eq!(client.try_execute(&o1, &id), Err(Ok(Error::InvalidStatus)));
    }

    #[test]
    fn init_rejects_invalid_threshold() {
        let env = Env::default();
        env.mock_all_auths();
        let contract_id = env.register(TimelockContract, ());
        let client = TimelockContractClient::new(&env, &contract_id);
        let o1 = Address::generate(&env);
        let owners = vec![&env, o1];

        assert_eq!(
            client.try_init(&owners, &0, &60),
            Err(Ok(Error::InvalidThreshold))
        );
        assert_eq!(
            client.try_init(&owners, &2, &60),
            Err(Ok(Error::InvalidThreshold))
        );
    }
}
