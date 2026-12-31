// Default "Jobs" post-form schemas.

import { getJobConfig } from "@/config/job";
import type { FormFieldDef, FormSection } from "../types";
import { basics, opts, pairs, YES_NO } from "./shared";


const workMode: FormFieldDef = {
  key: "workMode",
  type: "select",
  label: "Work Mode",
  options: pairs([
    ["onsite", "On-site"],
    ["hybrid", "Hybrid"],
    ["remote", "Remote"],
  ]),
};

const company: FormFieldDef = { key: "company", type: "text", label: "Company Name", width: "half" };
/** Asked in India only. */
const minEducation = (country: string): FormFieldDef[] =>
  country === "IN"
    ? [{ key: "minEducation", type: "select", label: "Minimum Education",
        options: pairs([["School", "School"], ["Diploma / ITI", "Diploma / ITI"], ["Graduate", "Graduate / Degree"], ["Post Graduate", "Post Graduate / Masters"], ["Any", "Any"]]) }]
    : [];
/** Shown under Listed By once Employer or Consultancy is picked (stored as "Agency"). */
const employerCompany: FormFieldDef = { key: "company", type: "text", label: "Company Name", showWhen: { field: "listedBy", in: ["Employer", "Agency"] } };
/** Posters type their own skills. */
const skillTags: FormFieldDef = {
  key: "skills",
  type: "tags",
  label: "Skills",
  placeholder: "Type a skill and press Enter",
  maxItems: 10,
};
const startDate: FormFieldDef = { key: "startDate", type: "date", label: "Start Date", immediateOption: "Immediately", dateLimit: "notPast" };
const applyLink: FormFieldDef = { key: "applyLink", type: "text", label: "Apply Link", placeholder: "https://" };

/** Values match the Jobs search's Field filter (components/create-alert/config/jobs.ts). */
const jobCategory: FormFieldDef = {
  key: "jobCategory",
  type: "select",
  label: "Job Category",
  required: true,
  display: "dropdown",
  options: pairs([
    ["it", "IT & Tech"],
    ["finance", "Finance & Accounts"],
    ["sales", "Sales & Marketing"],
    ["engineering", "Engineering"],
    ["healthcare", "Healthcare"],
    ["education", "Education"],
    ["admin", "Admin & Office"],
    ["creative", "Creative & Design"],
    ["hospitality", "Hospitality & Food"],
    ["retail", "Retail"],
    ["logistics", "Driving & Logistics"],
    ["construction", "Construction & Trades"],
    ["customer-service", "Customer Service"],
    ["other", "Other"],
  ]),
};

/** Values match the Jobs search's Experience Level filter; India says Fresher for entry level. */
const experienceLevel = (country: string): FormFieldDef => ({
  key: "experience",
  type: "select",
  label: "Experience Level",
  options: pairs([
    ["entry", country === "IN" ? "Fresher" : "Entry"],
    ["mid", "Mid"],
    ["senior", "Senior"],
    ["lead", "Lead"],
    ["manager", "Manager"],
  ]),
});

const listedBy = (country: string): FormFieldDef => ({
  key: "listedBy",
  type: "select",
  label: "Listed By",
  required: true,
  options: pairs([
    ["Employer", "Employer"],
    ["Individual", "Individual"],
    ["Agency", country === "IN" ? "Consultancy" : "Recruitment Agency"],
  ]),
});

/**
 * How a salary is quoted, beside each salary field. New posts start on the
 * market's usual period (`usual`, else GB per year, IN and SG per month).
 * Search compares salaries per month (lib/postFilterQuery.ts).
 */
const PAY_PERIOD_LABELS: Record<string, string> = {
  hour: "Per hour",
  day: "Per day",
  week: "Per week",
  month: "Per month",
  year: "Per year",
};
const payPeriod = (country: string, periods: string[], usual = country === "GB" ? "year" : "month"): FormFieldDef => {
  return {
    key: "salaryPeriod",
    type: "select",
    label: "Pay Period",
    options: periods.map((v) => ({ value: v, label: PAY_PERIOD_LABELS[v] })),
    defaultValue: periods.includes(usual) ? usual : "month",
    width: "half",
  };
};

/** A chip list ending in Others, with a text box for what Others is. Used by Skilled Worker and Helper / Maid. */
const roleWithOther = (key: string, label: string, otherLabel: string, options: [string, string][]): FormFieldDef[] => [
  { key, type: "select", label, required: true, options: pairs([...options, ["others", "Others"]]) },
  { key: `${key}Other`, type: "text", label: otherLabel, required: true, format: "letters", hint: "Letters and numbers only.", showWhen: { field: key, in: ["others"] } },
];

export const JOBS_SUBCATEGORIES = ["Full Time", "Part Time", "Freelance", "Internship", "Temporary / Seasonal", "Skilled Worker", "Helper / Maid", "Wanted"];

export function jobsSections(subcategory: string, country: string): FormSection[] | null {
  const c = getJobConfig(country);

  switch (subcategory) {
    case "Full Time":
      return [
        basics,
        {
          title: "Job",
          fields: [
            listedBy(country),
            jobCategory,
            employerCompany,
            // Salary From stays `salary`, so search and the listing price keep reading it
            { key: "salary", type: "currency", label: "Salary From", min: 1, width: "third" },
            { key: "salaryMax", type: "currency", label: "Salary To", min: 1, gteField: "salary", width: "third" },
            { ...payPeriod(country, ["hour", "month", "year"]), width: "third" },
            experienceLevel(country),
            workMode,
            startDate,
            ...minEducation(country),
            ...(country === "GB"
              ? [{ key: "visaSponsorship", type: "select", label: "Visa Sponsorship", options: YES_NO } satisfies FormFieldDef]
              : []),
            skillTags,
            { key: "deadline", type: "date", label: "Application Deadline", width: "half", dateLimit: "notPast" },
            { ...applyLink, format: "url" },
          ],
        },
      ];

    case "Part Time":
      return [
        basics,
        {
          title: "Job",
          fields: [
            listedBy(country),
            jobCategory,
            employerCompany,
            // India quotes part-time pay mostly per month; search turns it into an hourly rate
            ...(country === "IN"
              ? [
                  { key: "salary", type: "currency", label: "Pay", min: 1, width: "third" } satisfies FormFieldDef,
                  { ...payPeriod(country, ["hour", "day", "month"]), width: "two-thirds" } satisfies FormFieldDef,
                ]
              : [{ key: "hourlyRate", type: "currency", label: "Hourly Rate", min: 1, width: "half" } satisfies FormFieldDef]),
            experienceLevel(country),
            workMode,
            startDate,
            { key: "studentFriendly", type: "select", label: "Student Friendly", options: YES_NO, width: "half" },
            ...minEducation(country),
            skillTags,
            { key: "deadline", type: "date", label: "Application Deadline", width: "half", dateLimit: "notPast" },
            { ...applyLink, format: "url" },
          ],
        },
      ];

    case "Freelance":
      return [
        basics,
        {
          title: "Project",
          fields: [
            // Many gigs come from individuals, so the client's company is optional
            {
              key: "listedBy",
              type: "select",
              label: "Posted By",
              required: true,
              options: pairs([["Business", "Business"], ["Individual", "Individual"]]),
            },
            { ...jobCategory, width: "half" },
            { ...company, label: "Client / Company" },
            // Same choices as the Freelance search's Engagement filter
            {
              key: "engagement",
              type: "select",
              label: "Engagement",
              options: pairs([["oneoff", "One-off task"], ["project", "Fixed-term project"], ["ongoing", "Ongoing"]]),
            },
            experienceLevel(country),
            workMode,
            { key: "budgetType", type: "select", label: "Budget Type", options: pairs([["fixed", "Fixed"], ["hourly", "Hourly"]]), width: "half" },
            { key: "budgetAmount", type: "currency", label: "Budget", min: 1, width: "half" },
            {
              key: "contractDuration",
              type: "select",
              label: "Contract Duration",
              options: pairs([["under-1w", "Under 1 week"], ["1-4w", "1–4 weeks"], ["1-3m", "1–3 mo"], ["3-6m", "3–6 mo"], ["6m-plus", "6+ mo"]]),
            },
            startDate,
            { key: "deadline", type: "date", label: "Application Deadline", width: "half", dateLimit: "notPast" },
            ...minEducation(country),
            skillTags,
            { ...applyLink, format: "url" },
          ],
        },
      ];

    case "Internship":
      return [
        basics,
        {
          title: "Internship",
          fields: [
            jobCategory,
            listedBy(country),
            employerCompany,
            workMode,
            { key: "hours", type: "select", label: "Hours", options: pairs([["full-time", "Full-time"], ["part-time", "Part-time"]]) },
            // A choice, not free text, so the Internship search's Duration filter can match it.
            // No End Date: Start Date + Duration give it.
            {
              key: "duration",
              type: "select",
              label: "Duration",
              options: pairs([["1", "1 mo"], ["2", "2 mo"], ["3", "3 mo"], ["6", "6 mo"], ["12", "12 mo"]]),
              width: "half",
            },
            { ...startDate, width: "half" },
            // "Stipend" is Indian wording; elsewhere Paid saves as "stipend" too, so search reads one value
            {
              key: "stipendType",
              type: "select",
              label: "Stipend Type",
              options: pairs([["unpaid", "Unpaid"], ["stipend", country === "IN" ? "Stipend" : "Paid"]]),
              ...(country === "GB"
                ? { hint: "Most UK interns count as workers and must be paid at least the National Minimum Wage." }
                : {}),
              width: "half",
            },
            // Search compares stipends per month
            {
              key: "stipendAmount",
              type: "currency",
              label: "Stipend (per month)",
              min: 1,
              showWhen: { field: "stipendType", notIn: ["unpaid"] },
              width: "half",
            },
            {
              key: "openTo",
              type: "select",
              label: "Open To",
              options: pairs([["students", "Current students"], ["graduates", "Recent graduates"], ["both", "Both"]]),
            },
            {
              key: "jobOffer",
              type: "select",
              label: country === "IN" ? "Pre-Placement Offer (PPO)" : "Job Offer Possible",
              options: YES_NO,
              width: "half",
            },
            { key: "deadline", type: "date", label: "Application Deadline", width: "half", dateLimit: "notPast" },
            ...minEducation(country),
            skillTags,
            { ...applyLink, format: "url" },
          ],
        },
      ];

    case "Temporary / Seasonal":
      return [
        basics,
        {
          title: "Job",
          fields: [
            listedBy(country),
            { key: "seasonalWork", type: "multiselect", label: "Seasonal Work Category", options: pairs([
              ["festival-sales", "Festival Sales"], ["event-staff", "Event Staff"], ["promoter", "Promoter"], ["packing", "Packing"],
              ["delivery", "Delivery"], ["warehouse", "Warehouse"], ["catering", "Catering Helper"], ["security", "Security"],
              ["farm", "Farm / Harvest"], ["data-entry", "Data Entry"], ["others", "Others"],
            ]) },
            { key: "seasonalWorkOther", type: "text", label: "Other Work", format: "letters", hint: "Letters and numbers only.", showWhen: { field: "seasonalWork", in: ["others"] } },
            skillTags,
            employerCompany,
            workMode,
            // Same buckets as the Temporary / Seasonal search's Duration filter
            {
              key: "duration",
              type: "select",
              label: "Duration",
              options: pairs([["1m", "Under 1 mo"], ["3m", "1–3 mo"], ["6m", "3–6 mo"], ["12m", "6–12 mo"]]),
            },
            { ...startDate, width: "half" },
            { key: "endDate", type: "date", label: "End Date", width: "half", dateLimit: "notPast", gteField: "startDate" },
            { key: "hoursPerWeek", type: "number", label: "Hours per Week", unit: "hrs", min: 1, max: 60, width: "half" },
            // Temp pay is quoted per day in India, per hour in the UK and Singapore
            { key: "salary", type: "currency", label: "Pay", min: 1, width: "third" },
            { ...payPeriod(country, ["hour", "day", "week", "month"], country === "IN" ? "day" : "hour"), width: "two-thirds" },
            { key: "deadline", type: "date", label: "Application Deadline", width: "half", dateLimit: "notPast" },
            ...minEducation(country),
            { ...applyLink, format: "url" },
          ],
        },
      ];

    case "Skilled Worker":
      return [
        basics,
        {
          title: "Job",
          fields: [
            listedBy(country),
            employerCompany,
            ...roleWithOther("trade", "Trade", "Other Trade", [
              ["electrician", "Electrician"], ["plumber", "Plumber"], ["welder", "Welder"], ["painter", "Painter"],
              ["carpenter", "Carpenter"], ["mason", "Mason"], ["ac-technician", "AC / Appliance Technician"],
              ["mechanic", "Mechanic"], ["fitter", "Fitter"],
            ]),
            { key: "salary", type: "currency", label: "Pay", min: 1, width: "third" },
            { ...payPeriod(country, ["hour", "day", "month"]), width: "two-thirds" },
            { key: "experience", type: "select", label: "Experience", options: pairs([["entry", "Fresher"], ["mid", "1 - 5 years"], ["senior", "5+ years"]]) },
            startDate,
          ],
        },
      ];

    case "Helper / Maid":
      return [
        basics,
        {
          title: "Job",
          fields: [
            // Households and agencies hire here; only an agency has a company name
            { ...listedBy(country), options: listedBy(country).options!.filter((o) => o.value !== "Employer") },
            employerCompany,
            ...roleWithOther("helpRole", "Help Needed", "Other Help", [
              ["maid", "Maid"], ["cook", "Cook"], ["nanny", "Nanny"], ["caretaker", "Caretaker / Elder Care"],
              ["driver", "Driver"], ["gardener", "Gardener"],
            ]),
            { key: "workType", type: "select", label: "Work Type", options: pairs([["live-in", "Live-in"], ["full-day", "Full Day"], ["few-hours", "Few Hours"]]) },
            { key: "salary", type: "currency", label: "Pay", min: 1, width: "third" },
            { ...payPeriod(country, ["hour", "day", "month"]), width: "two-thirds" },
            startDate,
          ],
        },
      ];

    case "Wanted":
      return [
        basics,
        {
          title: "About You",
          fields: [
            // No name field: the ad already shows the poster's profile name
            // Job seekers post here; a consultancy may post for a candidate
            { ...listedBy(country), options: listedBy(country).options!.filter((o) => o.value !== "Employer") },
            jobCategory,
            // Values match the Wanted search's Looking For filter (lib/postFilterQuery.ts maps them)
            {
              key: "employmentType",
              type: "multiselect",
              label: "Open To",
              options: pairs([["full-time", "Full Time"], ["part-time", "Part Time"], ["internship", "Internship"], ["freelance", "Freelance"], ["temporary", "Temporary"], ["contract", "Contract"]]),
            },
            experienceLevel(country),
            // Several choices, so it's saved apart from the single-choice Work Mode
            {
              key: "preferredWorkMode",
              type: "multiselect",
              label: "Preferred Work Mode",
              options: workMode.options,
            },
            { key: "salary", type: "currency", label: "Expected Salary", min: 1, width: "third" },
            { ...payPeriod(country, ["hour", "month", "year"]), width: "two-thirds" },
            { key: "available_from", type: "date", label: "Available From", immediateOption: "Immediately", width: "half", dateLimit: "notPast" },
            ...(country === "IN"
              ? [{
                  key: "education",
                  type: "select",
                  label: "Highest Education",
                  options: pairs([["School", "School"], ["Diploma / ITI", "Diploma / ITI"], ["Graduate", "Graduate / Degree"], ["Post Graduate", "Post Graduate / Masters"]]),
                } satisfies FormFieldDef]
              : []),
            ...(country === "GB"
              ? [{ key: "rightToWork", type: "select", label: "Right to Work", options: pairs([["yes", "Yes"], ["sponsorship", "Need sponsorship"]]) } satisfies FormFieldDef]
              : []),
            ...(country === "SG"
              ? [{
                  key: "rightToWork",
                  type: "select",
                  label: "Right to Work",
                  options: pairs([["citizen-pr", "Citizen / PR"], ["work-pass", "Have a work pass"], ["need-pass", "Need a work pass"]]),
                } satisfies FormFieldDef]
              : []),
            skillTags,
            { key: "languages", type: "tags", label: "Languages", placeholder: "Type a language and press Enter", maxItems: 5 },
            {
              key: "preferred_locations",
              type: "tags",
              label: "Preferred Locations",
              placeholder: "Type a location and press Enter",
              format: "place",
              maxItems: 5,
            },
          ],
        },
      ];

    default:
      return null;
  }
}
