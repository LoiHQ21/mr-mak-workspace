export const statusLabels = { idea: 'Idea', 'in-progress': 'In progress', review: 'Ready for review', done: 'Done' }
// On a board the first status is work that has not started.
export const boardStatusLabels = { ...statusLabels, idea: 'To do' }
