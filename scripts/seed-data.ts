export const universities = [
  { name: "Northfield University", shortName: "NFU", slug: "northfield", location: "Sample campus" },
  { name: "Riverside Institute of Technology", shortName: "RIT-S", slug: "riverside", location: "Sample campus" },
  { name: "Eastbridge College", shortName: "EBC", slug: "eastbridge", location: "Sample campus" },
];
export const departments = [
  ["Computer Science and Engineering", "cse"], ["Electrical and Electronic Engineering", "eee"],
  ["Business Administration", "bba"], ["Mathematics", "mathematics"], ["Physics", "physics"],
];
export const subjects = [
  ["Data Structures", "data-structures", "cse"], ["Database Systems", "database-systems", "cse"],
  ["Operating Systems", "operating-systems", "cse"], ["Circuit Analysis", "circuit-analysis", "eee"],
  ["Accounting", "accounting", "bba"], ["Marketing", "marketing", "bba"],
  ["Calculus", "calculus", "mathematics"], ["Linear Algebra", "linear-algebra", "mathematics"],
  ["Mechanics", "mechanics", "physics"],
];
export const categories = [
  ["Lecture notes", "lecture-notes"], ["Summary", "summary"], ["Past paper", "past-paper"],
  ["Lab report", "lab-report"], ["Assignment", "assignment"], ["Slides", "slides"],
];

// Sample accounts for local development only. The seed script refuses to create them in production.
export const demoPassword = "Sample-pass-2026";
export const demoUsers = [
  { email: "admin@unote.test", username: "site_admin", displayName: "Sample Admin", role: "admin" as const },
  { email: "maya@unote.test", username: "maya_sample", displayName: "Maya Sample", role: "user" as const },
  { email: "omar@unote.test", username: "omar_sample", displayName: "Omar Sample", role: "user" as const },
];

export const demoNotes = [
  { title: "Binary trees and heaps: a one-evening summary", subject: "data-structures", code: "CSE 2215", uni: "northfield", sem: 3, category: "summary", keywords: "trees, heaps, recursion", featured: true,
    pages: [["Binary trees", "A binary tree is a structure in which every node has at most two children.", "Traversals: in-order visits left, node, right. Pre-order visits the node first.", "In a binary search tree, in-order traversal yields keys in sorted order."], ["Heaps", "A binary heap is a complete binary tree stored in an array.", "For index i: left child 2i+1, right child 2i+2, parent floor((i-1)/2).", "Insert and remove-top both take O(log n). Building a heap takes O(n)."]] },
  { title: "Normalisation from 1NF to BCNF with worked examples", subject: "database-systems", code: "CSE 3521", uni: "northfield", sem: 5, category: "lecture-notes", keywords: "normalisation, keys, dependencies", featured: true,
    pages: [["First to third normal form", "1NF: every attribute holds a single atomic value.", "2NF: no non-key attribute depends on only part of a candidate key.", "3NF: no non-key attribute depends transitively on a key."], ["Boyce-Codd normal form", "For every non-trivial dependency X -> Y, X must be a superkey.", "BCNF decompositions are lossless but may not preserve every dependency."]] },
  { title: "CPU scheduling algorithms compared", subject: "operating-systems", code: "CSE 4305", uni: "riverside", sem: 6, category: "lecture-notes", keywords: "scheduling, round robin, processes", featured: true,
    pages: [["Scheduling", "First come first served is simple but suffers from the convoy effect.", "Shortest job first minimises average waiting time when burst lengths are known.", "Round robin gives each process a fixed quantum and is fair for interactive work."]] },
  { title: "Kirchhoff's laws and nodal analysis", subject: "circuit-analysis", code: "EEE 1201", uni: "riverside", sem: 2, category: "summary", keywords: "kirchhoff, nodal, circuits",
    pages: [["Kirchhoff's laws", "Current law: the currents entering a node sum to zero.", "Voltage law: the voltages around any closed loop sum to zero.", "Nodal analysis applies the current law at each non-reference node."]] },
  { title: "Integration techniques revision sheet", subject: "calculus", code: "MAT 1102", uni: "eastbridge", sem: 1, category: "summary", keywords: "integration, substitution, by parts",
    pages: [["Integration", "Substitution reverses the chain rule.", "Integration by parts: integral of u dv equals uv minus integral of v du.", "Partial fractions handle rational functions with factorable denominators."]] },
  { title: "Eigenvalues and eigenvectors explained", subject: "linear-algebra", code: "MAT 2201", uni: "northfield", sem: 3, category: "lecture-notes", keywords: "eigenvalues, matrices",
    pages: [["Eigenvalues", "A non-zero vector v is an eigenvector of A when Av = lambda v.", "Eigenvalues solve det(A - lambda I) = 0.", "A matrix with n independent eigenvectors can be diagonalised."]] },
  { title: "Double-entry bookkeeping basics", subject: "accounting", code: "ACT 1101", uni: "eastbridge", sem: 1, category: "lecture-notes", keywords: "debit, credit, ledger",
    pages: [["The accounting equation", "Assets equal liabilities plus equity.", "Every transaction has equal debits and credits.", "Debits increase assets and expenses; credits increase liabilities, equity and revenue."]] },
  { title: "Newton's laws: practice problems", subject: "mechanics", code: "PHY 1101", uni: "riverside", sem: 1, category: "assignment", keywords: "newton, forces", status: "pending" as const,
    pages: [["Problems", "1. A 2 kg block is pushed with 10 N on a frictionless surface. Find its acceleration.", "2. Draw the free-body diagram of a book resting on a slope."]] },
];
