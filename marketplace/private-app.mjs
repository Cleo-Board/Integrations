// A private app: nobody opens it, and only the company that made it uses it. It lists the tickets of each company that
// installed it that nobody is assigned to. Run it from a scheduler.
import { pathToFileURL } from 'node:url';
import { fromEnvironment } from './cleo-board.mjs';

export async function unassignedTickets(cleoBoard) {
  const companies = [];
  for (const install of await cleoBoard.installs()) {
    const tickets = [];
    let next = '/tickets?limit=100';
    while (next) {
      const page = await cleoBoard.call(install.app_install_id, 'GET', next);
      tickets.push(...page.items.filter(ticket => ticket.assigneeIds.length === 0).map(ticket => ticket.key));
      next = page.nextCursor ? `/tickets?limit=100&cursor=${encodeURIComponent(page.nextCursor)}` : null;
    }
    companies.push({ company: install.company_name, tickets });
  }
  return companies;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const { company, tickets } of await unassignedTickets(fromEnvironment())) {
    console.log(`${company}: ${tickets.length === 0 ? 'every ticket has an assignee' : tickets.join(', ')}`);
  }
}
