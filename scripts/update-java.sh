# SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
# Copyright (C) 2006-2026 DIY Accounting Limited

# run from the repository root, where ./mvnw and pom.xml are
cd "$(dirname "$0")/.." || exit 1

# remove Maven's build outputs and cached resolution
rm -rf target
rm -rf cdk-submit-environment.out
rm -rf cdk-submit-application.out
rm -rf ~/.m2/repository/

# clean + resolve dependencies fresh
./mvnw clean
./mvnw versions:display-dependency-updates

# update to latest *minor* versions allowed by your pom
./mvnw versions:use-latest-releases -DprocessPlugins=true -DprocessDependencies=false -DprocessParent=false -DallowMajorUpdates=true -DgenerateBackupPoms=false
./mvnw versions:use-latest-releases -DprocessPlugins=false -DprocessDependencies=true -DprocessParent=false -DallowMajorUpdates=true -DgenerateBackupPoms=false
./mvnw versions:use-latest-releases -DprocessPlugins=false -DprocessDependencies=false -DprocessParent=true -DallowMajorUpdates=true -DgenerateBackupPoms=false

# update transitive dependencies
./mvnw versions:use-latest-releases -DgenerateBackupPoms=false

# install dependencies freshly
./mvnw dependency:resolve

# build the project
./mvnw install

# "npm link" equivalent = install to local repo so other projects can depend on it
./mvnw install

# display any remaining updates
./mvnw versions:display-dependency-updates -DincludeSnapshots=false | grep -Ev 'alpha|beta|rc|cr|M[0-9]+' || true

git restore web/public/submit.deployment-name.txt web/public/submit.environment-name.txt || true
