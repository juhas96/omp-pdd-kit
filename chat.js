/**
 * OMP gives its shells `PI_SESSION_ID`, so the kit records an OMP chat as a Pi chat. OMP also keeps
 * chats in Pi's file format, so Pi's reader finds them when it looks in OMP's folder. A chat that
 * isn't there may still be a real Pi chat.
 */
export function chatReaders({ piReader, agentNames }, sessionsFolder) {
  agentNames.omp ??= 'OMP'
  const missing = found => found.unreachable?.kind === 'history-not-found'
  const ompCommand = session => session === undefined ? undefined : `omp --resume ${session}`
  // The kit shows the session's name but gives its command only for a chat it can't show.
  const withCommand = ({ excerpt }, agent, command) => ({
    excerpt: { ...excerpt, agent, ...command && { session: `${excerpt.session}. To reopen it: ${command}` } },
  })
  const reader = {
    ...piReader,
    resume: ompCommand,
    async find(claim, place, context) {
      claim.agent = 'pi'
      const env = { ...context.env, PI_CODING_AGENT_SESSION_DIR: sessionsFolder }
      const omp = await piReader.find(claim, place, { ...context, env })
      if (omp.excerpt) return withCommand(omp, 'omp', ompCommand(claim.session))
      if (missing(omp)) {
        const pi = await piReader.find(claim, place, context)
        if (pi.excerpt) return withCommand(pi, 'pi', piReader.resume(claim.session))
        if (!missing(pi)) return pi
      }
      // The kit reads a missing chat's name and command from the claim.
      claim.agent = 'omp'
      return { unreachable: { ...omp.unreachable, agent: 'omp' } }
    },
  }
  return { omp: reader, pi: { ...reader, resume: piReader.resume } }
}

/** A chat link as the kit records it: it knows an OMP chat only as a Pi chat. */
export const kitLink = text => text.replace(/(\(pdd-chat:[^)]*[?&])omp=/g, '$1pi=')
