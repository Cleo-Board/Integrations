'use strict';

// Hidden triggers that fill the team, project and people dropdowns. Each reads every page of its list.

const { listAll } = require('../api');

const teamList = {
  key: 'team_list',
  noun: 'Team',
  display: {
    label: 'List Teams',
    description: 'Lists the teams in the company, for the team dropdowns.',
    hidden: true,
  },
  operation: {
    perform: async z => {
      const teams = await listAll(z, 'listTeams');
      // A project's own team has no key, so it is named by its id.
      return teams.map(team => ({
        ...team,
        value: team.key || team.id,
        label: team.key ? `${team.name} (${team.key})` : team.name,
      }));
    },
  },
};

const projectList = {
  key: 'project_list',
  noun: 'Project',
  display: {
    label: 'List Projects',
    description: 'Lists the projects in the company, for the project dropdowns.',
    hidden: true,
  },
  operation: {
    perform: async z => {
      const projects = await listAll(z, 'listProjects');
      return projects.map(project => ({ ...project, label: project.name }));
    },
  },
};

const personList = {
  key: 'person_list',
  noun: 'Person',
  display: {
    label: 'List People',
    description: 'Lists the people in the company, for the assignee dropdowns.',
    hidden: true,
  },
  operation: {
    perform: async z => {
      const people = await listAll(z, 'listPeople');
      return people.map(person => ({
        ...person,
        label: person.alias ? `${person.name} (@${person.alias})` : person.name,
      }));
    },
  },
};

module.exports = { teamList, projectList, personList };
